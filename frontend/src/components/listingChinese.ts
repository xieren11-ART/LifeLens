// Common listing formats can be displayed immediately, including while AI review is pending.
const places: Record<string, string> = {
  'farrer park': '花拉公园', 'serangoon rd': '实龙岗路', 'serangoon road': '实龙岗路',
  'jalan besar': '惹兰勿刹', kovan: '高文', hougang: '后港', punggol: '榜鹅', sengkang: '盛港',
  clementi: '金文泰', queenstown: '女皇镇', 'jurong west': '裕廊西', 'boon lay': '文礼',
  tampines: '淡滨尼', woodlands: '兀兰', bedok: '勿洛', 'ang mo kio': '宏茂桥',
}
const place = (name: string) => places[name.trim().toLowerCase()] || name.trim()
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

const phrases: Record<string, string> = {
  'prime city location': '市中心地段', studio: '开间', 'studio apartment': '开间公寓',
  'common room': '普通房', 'single room': '单人间',
  'room rental': '单间出租', 'whole unit': '整套出租', 'fully furnished': '家具齐全',
  'available immediately': '可立即入住', 'available now': '现在可入住',
  'no cooking': '不可做饭', 'light cooking only': '仅可简单烹饪',
  'wifi & utilities': '无线网络和水电', 'free wifi': '免费无线网络',
  'utilities included': '含水电费', 'utilities excluded': '不含水电费',
  'wi-fi included': '含无线网络', 'wifi included': '含无线网络', 'utilities not included': '不含水电费',
  'staying with owner': '与房东同住', 'no owner stays': '房东不住在这里', 'visitors allowed': '允许访客',
  'all cooking': '可做饭', 'no visitors': '不允许访客', 'semi-detached house': '半独立式住宅',
  'hdb flat': '组屋', 'condominium': '公寓', 'master bedroom': '主人房', 'master room': '主人房',
  'female prefer': '女生优先', 'female preferred': '女生优先', 'male prefer': '男生优先', 'male preferred': '男生优先',
  'free common corridor cleaning (weekly)': '免费清洁公共走廊（每周一次）',
}

const titleWords: Record<string, string> = {
  'available for rent in': '出租，位于', 'for rent in': '出租，位于', 'for rent': '出租',
  'common room': '普通房', 'master room': '主人房', 'master bedroom': '主人房', 'single room': '单人间',
  'with balcony': '带阳台', balcony: '阳台', spacious: '宽敞', 'walkup unit': '无电梯住宅',
}

function translatePart(raw: string): string {
  const text = raw.trim()
  const key = text.toLowerCase()
  if (phrases[key] || places[key]) return phrases[key] || places[key]
  let m = /^ready to move in(?:\s+(.+))?$/i.exec(text)
  if (m) return (m[1] ? (phrases[m[1].toLowerCase()] || m[1]) + '，' : '') + '可立即入住'
  m = /^(.*?)\s*(\d+)\s*bedrooms?(?:\s+(for rent))?$/i.exec(text)
  if (m) return (m[1] ? place(m[1]) + ' ' : '') + m[2] + ' 卧室' + (m[3] ? '出租' : '')
  m = /^(\d[\d,.]*)\s*sq\.?\s*ft\.?$/i.exec(text)
  if (m) return m[1] + ' 平方英尺'
  m = /^available from (\d{1,2}) ([a-z]+) (\d{4})$/i.exec(text)
  if (m && months.includes(m[2].slice(0, 3).toLowerCase())) {
    return m[3] + ' 年 ' + (months.indexOf(m[2].slice(0, 3).toLowerCase()) + 1) + ' 月 ' + Number(m[1]) + ' 日起可入住'
  }
  m = /^([\d,.]+)\s*(km|m)\s*\((\d+)\s*mins?(?:utes?)?\)\s*from\s+(?:([A-Z]{1,3}\d+)\s+)?(.+?)\s+MRT Station$/i.exec(text)
  if (m) return '距' + place(m[5]) + '地铁站' + (m[4] ? '（' + m[4] + '）' : '') + ' ' + m[1] +
    (m[2].toLowerCase() === 'km' ? ' 公里' : ' 米') + '（' + m[3] + ' 分钟）'
  m = /^free aircon servicing\s*\(\s*(\d+)\s*[-–]\s*(\d+)\s*months?\s+(\d+)\s*times?\s*\)$/i.exec(text)
  if (m) return '免费空调保养（每 ' + m[1] + '–' + m[2] + ' 个月 ' + m[3] + ' 次）'
  // Translate descriptive words in a title while leaving unrecognised address/name segments intact.
  return text.replace(/\b(?:available for rent in|for rent in|for rent|common room|master room|master bedroom|single room|with balcony|balcony|spacious|walkup unit)\b/gi,
    match => titleWords[match.toLowerCase()]).replace(/([一-鿿])\s+(?=[一-鿿])/g, '$1')
}

export function listingChinese(original?: string, translated?: string) {
  if (!original) return ''
  // A comma inside a number or the slash in a unit is not a phrase separator.
  const parts = original.replace(/^\s*\|+|\|+\s*$/g, '').split(/(\s*\|\s*|\s+·\s+|,\s+|\s+\/\s+|\s+and\s+)/i)
  const local = parts.map((part, i) => i % 2 ? part : translatePart(part))
  const changed = local.some((part, i) => i % 2 === 0 && part !== parts[i].trim())
  // Prefer the full model translation to a partial local substitution.
  if (translated && (!changed || local.some((part, i) => i % 2 === 0 && /[a-z]{3,}/i.test(part)))) return translated
  if (!changed) return original
  return local.map((part, i) => {
    if (i % 2 === 0) return part
    if (part.trim() === ',') return '，'
    return /^(?:and|\|)$/i.test(part.trim()) ? '、' : part
  }).join('').trim()
}
