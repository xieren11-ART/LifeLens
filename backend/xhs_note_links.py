"""Match a Xiaohongshu search hit to the public note it actually links to."""
import re
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from html import unescape
from html.parser import HTMLParser
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

import httpx

NOTE_HOSTS = ("www.xiaohongshu.com", "www.rednote.com")
NOTE_PATH = re.compile(r"/(?:explore|discovery/item|user/profile/[0-9a-f]{24})/([0-9a-f]{24})/?", re.I)
REDNOTE_PATH = re.compile(r"/(?:(?:en|zh)/)?discovery/item/([0-9a-f]{24})/?", re.I)


def note_link(raw: str) -> tuple[str, str] | None:
    try:
        url = urlsplit(raw)
    except ValueError:
        return None
    host = "www." + url.netloc.lower().removeprefix("www.")
    if url.scheme != "https" or host not in NOTE_HOSTS:
        return None
    pattern = REDNOTE_PATH if host == "www.rednote.com" else NOTE_PATH
    match = pattern.fullmatch(url.path)
    if not match:
        return None
    share = [(k, v) for k, v in parse_qsl(url.query) if k in {"xsec_token", "xsec_source"}]
    return match[1].lower(), urlunsplit(("https", host, url.path, urlencode(share), ""))


class NoteMetadata(HTMLParser):
    def __init__(self):
        super().__init__()
        self.values = {}

    def handle_starttag(self, tag, attrs):
        if tag == "meta":
            fields = dict(attrs)
            key = fields.get("property")
            if key in {"og:url", "og:title"} and fields.get("content"):
                self.values.setdefault(key, fields["content"])


def page_title(link, client):
    note_id, url = link
    for _ in range(3):
        with client.stream("GET", url) as response:
            if response.is_redirect:
                dest = note_link(urljoin(url, response.headers.get("location", "")))
                if not dest or dest[0] != note_id:
                    return ""
                url = dest[1]
                continue
            if response.status_code != 200 or "text/html" not in response.headers.get("content-type", ""):
                return ""
            parser = NoteMetadata()
            length = 0
            for chunk in response.iter_text(chunk_size=8192):
                length += len(chunk)
                parser.feed(chunk)
                if len(parser.values) == 2:
                    target = note_link(parser.values["og:url"])
                    return parser.values["og:title"] if target and target[0] == note_id else ""
                if length >= 384 * 1024:
                    break
            return ""
    return ""


@lru_cache(maxsize=512)
def _public_title(link, window):
    try:
        with httpx.Client(timeout=2.0, headers={"Accept-Language": "zh-CN,zh;q=0.9"}) as client:
            return page_title(link, client)
    except (httpx.HTTPError, ValueError):
        return ""


def title_key(title):
    plain = re.sub(r"<[^>]*>", "", unescape(title))
    plain = re.sub(r"\s*[-|｜]\s*(?:小红书|rednote)\s*$", "", plain, flags=re.I)
    return "".join(c for c in unicodedata.normalize("NFKC", plain).casefold() if c.isalnum())


def checked_rows(rows):
    """Keep a direct note only if both its ID and its indexed title agree."""
    links = [note_link(row["url"]) for row in rows]
    unique = dict.fromkeys(link for link in links if link)
    if not unique:
        return rows  # Search results can also contain clearly labelled author pages.
    window = int(time.monotonic() // 300)
    with ThreadPoolExecutor(max_workers=min(6, len(unique))) as pool:
        titles = dict(zip(unique, pool.map(lambda link: _public_title(link, window), unique)))
    return [row for row, link in zip(rows, links)
            if not link or (titles[link] and title_key(titles[link]) == title_key(row["title"]))]
