import { excerpt, viewingClauses, type Finding } from './review'

export const viewingExtraStatus = '补充提醒'
const maxExtras = 2

// These actions are also available for previously saved plans and when the model is offline.
type ViewingCheck = { id: string; clue: RegExp; covered: RegExp; skip?: RegExp; title: string; tip: string }
const checks: ViewingCheck[] = [
  {
    id: 'video-route', clue: /远程看房|视频看房|线上看房|只能.{0,4}视频|virtual (?:tour|viewing)|video (?:tour|viewing)/i,
    covered: /(?:门牌|入口|楼号).{0,22}(?:连续|一镜到底|一路|拍到|走到)|(?:连续|一镜到底).{0,22}(?:门牌|入口)|continuous.{0,14}(?:tour|video)/i,
    title: '连线核对实际出租的房间', tip: '视频时请对方从门牌连续拍到卧室，沿途指出共用区域，再对照挂牌照片。',
  },
  {
    id: 'drain', clue: /独卫|独立卫浴|(?:浴室|卫生间)(?!门|入口)|淋浴|bathroom(?! door| entrance)|shower|en[ -]?suite/i,
    covered: /排水|地漏|下水(?:口|道|管|速度|慢|顺不顺|通畅)|积水|排走|drain|pooling/i,
    skip: /(?:我试过|已试|实测|已确认|已检查)[^。！？\n]{0,16}排水(?:正常|通畅|顺畅)|排水已(?:经)?(?:试过|实测|确认)|drain(?:s|age)? (?:already )?tested/i,
    title: '试一下浴室排水', tip: '打开花洒放一会儿水，关水后看地漏旁有没有积水。',
  },
  {
    id: 'damp', clue: /窗户|外窗|无窗|通风|采光|底楼|一楼|底层|半地下|window|ground floor|basement/i,
    covered: /潮(?:湿|气|味|痕)|发霉|霉(?:点|斑|味|迹|菌)|水(?:渍|痕)|返潮|渗水|damp|mou?ld|water stains?/i,
    skip: /已(?:经)?(?:检查|看|查)过[^。！？\n]{0,24}(?:无|没有)(?:霉|潮|水渍)/,
    title: '看看卧室有没有潮痕', tip: '看墙角、踢脚线和柜子背面有没有水渍或霉点，闻一闻有没有潮味。',
  },
  {
    id: 'late-entry', clue: /晚归|深夜回|凌晨.{0,4}回|夜间.{0,12}(?:门|出入)|home late|late[- ]night (?:return|entr|access)|return(?:ing)? (?:home )?late/i,
    covered: /门禁|门卡|夜里进|晚归.{0,10}(?:门|入口)|夜间.{0,12}(?:入口|照明)|after.hours access|night entrance|key.?card/i,
    title: '确认晚归时怎么进楼', tip: '让对方指出夜间可用的入口，看看从入口到房门的照明，确认是否需要门卡。',
  },
  {
    id: 'exhaust', clue: /做饭|开火|炒菜|煎炒|cook(?:ing)?|hob/i,
    skip: /(?:不|不能|禁止|不可|不允许|不需要|不打算)(?:在家)?(?:做饭|做菜|开火|炒菜)|只(?:可|能|用).{0,5}(?:微波|加热)|no cooking|not allowed to cook|microwave only/i,
    covered: /排烟|油烟|抽风机|range hood|extractor|exhaust fan/i,
    title: '试厨房的排烟', tip: '请对方演示做饭时怎么排烟，站到卧室门口感受一下油烟会不会飘进来。',
  },
  {
    id: 'room-lock', clue: /单间|单人间|普通房|合租|合住|共住|室友|分租|roommates?|flatmates?|(?:common|single) room|shared (?:flat|apartment)/i,
    skip: /(?:不(?:是|用)?|无需)(?:合租|合住)|(?:没有|无)室友|no (?:roommates?|flatmates?)/i,
    covered: /上锁|房门锁|卧室.{0,7}(?:锁|钥匙)|备用钥匙|bedroom lock|spare keys?/i,
    title: '试卧室门锁', tip: '在卧室里外各试一次门锁，问清谁保管备用钥匙。',
  },
  {
    id: 'handover', clue: /带家具|全配|拎包入住|furnished|家具齐全/i,
    covered: /交接清单|物品清单|家具.{0,10}(?:拍照|留照)|记录已有损坏|inventory|condition report/i,
    title: '把留下的家具记进交接清单', tip: '逐件确认交房时会留下哪些家具，拍下已有划痕，请房东一起核对。',
  },
]

const actionText = (row: Finding) => row.title + ' ' + row.tip
const compact = (value: string) => value.replace(/[\s\p{P}]/gu, '').toLowerCase()

export function completeViewingFindings(description: string, findings: Finding[]): Finding[] {
  const direct = findings.filter(row => row.status !== viewingExtraStatus)
  if (!direct.length) return direct
  const result = [...direct]
  const clauses = viewingClauses(description)
  const focus = description.match(/(?:只想|只关心|只考虑|仅想|仅关心|最担心|only interested in|my only concern is)\s*([^。！？.!?\n]+)/i)?.[1]
  function add(row: Finding) {
    if (result.length >= direct.length + maxExtras) return
    const matches = checks.filter(check => check.covered.test(actionText(row)))
    const clue = row.quote || description
    if (matches.length && !matches.some(check => check.clue.test(clue) || check.covered.test(clue))) return
    if (matches.some(check => check.skip?.test(description))) return
    if (focus && matches.length && !matches.some(check => check.clue.test(focus) || check.covered.test(focus))) return
    if (result.some(existing => compact(existing.title) === compact(row.title) ||
      compact(existing.tip) === compact(row.tip) ||
      matches.some(check => check.covered.test(actionText(existing))))) return
    result.push(row)
  }
  for (const row of findings) {
    if (row.status === viewingExtraStatus) add(row)
  }
  for (const check of checks) {
    if (result.length >= direct.length + maxExtras) break
    const clause = clauses.find(line => check.clue.test(line))
    if (!clause || check.skip?.test(description)) continue
    if (focus && !check.clue.test(focus) && !check.covered.test(focus)) continue
    add({ id: 'extra-' + check.id, status: viewingExtraStatus, title: check.title, tip: check.tip, quote: excerpt(clause, check.clue), sources: [] })
  }
  return result
}
