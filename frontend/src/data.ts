// Frame 10 · 三个底部 tab 主界面的演示数据
export interface CountCard {
  id: string
  label: string
  icon: 'home' | 'book' | 'bell' | 'people' | 'box' | 'clipboard'
}

export const FAVORITE_COUNTS: CountCard[] = [
  { id: 'listing', label: '候选房源', icon: 'home' },
  { id: 'knowledge', label: '知识与经验', icon: 'book' },
  { id: 'alert', label: '助手提醒', icon: 'bell' },
  { id: 'roommate', label: '潜在室友', icon: 'people' },
  { id: 'idle', label: '闲置物品', icon: 'box' },
  { id: 'viewing', label: '看房互助', icon: 'clipboard' },
]

export type HubCategory = 'roommate' | 'viewing' | 'idle'

type HubCaseBase = {
  id: string
  name: string
  description: string
  facts: [string, string][]
}

export type HubCase = HubCaseBase & (
  | { category: 'roommate'; profile: string; match?: string; tags: string[]; avatar?: string }
  | { category: 'viewing'; request: string }
  | { category: 'idle'; price: string; photo: string }
)

export const HUB_CASES: HubCase[] = [
  {
    category: 'roommate', id: 'alice', name: 'Alice', profile: 'NUS · 硕士',
    avatar: new URL('./assets/hub-avatar.png', import.meta.url).href,
    match: '3项偏好相同', tags: ['预算相近', '作息规律', '喜欢做饭'],
    description: '想在金文泰找人一起合租。我晚上十一点左右休息，周末会煮一锅饭，也欢迎室友来搭伙。',
    facts: [['想住哪里', 'Clementi / Dover'], ['每人月租', 'S$1,100–1,400'], ['合租约定', '各自一间卧室，厨房用完随手收拾']],
  },
  {
    category: 'roommate', id: 'xiaolin', name: '小林', profile: 'NUS · 交换生', tags: ['早睡早起', '可短租', '爱跑步'],
    avatar: new URL('./assets/hub-xiaolin.jpg', import.meta.url).href,
    description: '下学期来 NUS 交换，想找同样住一学期的室友。我早上常去跑步，回来会尽量放轻声音。',
    facts: [['想住哪里', 'Kent Ridge / West Coast'], ['每人月租', 'S$1,000–1,300'], ['计划租期', '一个学期，入住时间可商量']],
  },
  {
    category: 'roommate', id: 'axu', name: '阿许', profile: 'NTU · 博士生', tags: ['喜欢安静', '接受养猫', '长期合租'],
    avatar: new URL('./assets/hub-axu.jpg', import.meta.url).href,
    description: '平时在实验室，有时回家比较晚。希望卧室各自独立，公共区域一起打理，家里有猫也欢迎。',
    facts: [['想住哪里', 'Pioneer / Boon Lay'], ['每人月租', 'S$950–1,200'], ['计划租期', '一年左右']],
  },
  {
    category: 'viewing', id: 'clementi', name: 'Clementi 周边', request: '还在国内，希望有人帮忙确认房间实际情况。',
    description: '想请附近的同学和房东约好后看一眼普通房，拍下从门口到窗边的全景，帮我判断书桌旁能不能放下一张椅子。',
    facts: [['希望时间', '周六 14:00–16:00'], ['会合地点', 'Clementi 地铁站'], ['想确认', '卧室采光、桌边空间、洗手间是否共用']],
  },
  {
    category: 'viewing', id: 'dover', name: 'Dover 地铁站旁', request: '课表排得满，想找同学顺路听听晚高峰的车流声。',
    description: '房间的窗户朝向大路。我主要想知道傍晚开窗时的噪音，也想看看从地铁站回家要经过几个路口。',
    facts: [['希望时间', '周五 18:00–19:00'], ['会合地点', 'Dover 地铁站 A 出口'], ['想确认', '开窗噪音、回家路线和沿途照明']],
  },
  {
    category: 'viewing', id: 'boon-lay', name: 'Boon Lay 文礼', request: '入学前想确认厨房能不能做饭，希望有人帮忙视频看房。',
    description: '我会提前和房东约好视频。希望同学帮我看看冰箱能分到哪一层，厨房有没有排烟，以及洗衣机放在哪里。',
    facts: [['希望时间', '周日 10:00–11:30'], ['会合地点', 'Boon Lay 巴士转换站'], ['想确认', '炉灶使用约定、冰箱空间、洗衣安排']],
  },
  {
    category: 'idle', id: 'desk', name: '学习桌', price: 'S$25 · 可置换',
    photo: new URL('./assets/hub-desk.png', import.meta.url).href,
    description: '搬家腾出一张白色书桌，放一台显示器和笔记本刚好。桌面边缘有轻微使用痕迹，可拆腿搬运。',
    facts: [['尺寸', '约 100 × 60 厘米'], ['交接地点', 'Clementi，自取'], ['也可换', '一盏可调光阅读灯']],
  },
  {
    category: 'idle', id: 'cooker', name: '电饭煲', price: '免费转让',
    photo: new URL('./assets/hub-cooker.png', import.meta.url).href,
    description: '换了大锅，这只小电饭煲送给刚搬家的同学。煮饭和保温都能用，交接时可以插电试一下。',
    facts: [['适合使用', '一至两人'], ['随附物品', '内胆、电源线、饭勺'], ['交接地点', 'Kent Ridge，工作日傍晚']],
  },
  {
    category: 'idle', id: 'reading-lamp', name: '阅读灯', price: 'S$12 · 可置换',
    photo: new URL('./assets/hub-lamp.jpg', import.meta.url).href,
    description: '灰色金属灯罩可以转动，晚上看书时能把光落在书页上。灯泡一起给，可以现场试亮。',
    facts: [['物品状态', '灯罩有细小划痕'], ['交接地点', 'Dover 地铁站'], ['也可换', '两个带盖收纳盒']],
  },
  {
    category: 'idle', id: 'armchair', name: '布艺单人椅', price: 'S$30 · 自取',
    photo: new URL('./assets/hub-chair.jpg', import.meta.url).href,
    description: '奶油色布椅，平时放在窗边读书用。椅脚稳固，布面有少量使用痕迹，建议两个人一起搬。',
    facts: [['座宽', '约 55 厘米'], ['物品状态', '布面已清洁，椅套不可拆'], ['交接地点', 'Queenstown，周末自取']],
  },
]

export interface ProfilePlan {
  greeting: string
  profile: string
  daysLeft: number
  current: number
  total: number
  nextStep: string
  // 计划卡右上角的进度状态提示（如「进度良好!」），由后端按当前进度传入
  statusLabel: string
}

export const PROFILE_PLAN: ProfilePlan = {
  greeting: '我的留学档案',
  profile: 'Singapore · NUS · 硕士',
  daysLeft: 40,
  current: 2,
  total: 6,
  nextStep: '核实候选房源及费用',
  statusLabel: '进度良好!',
}

export interface ProfileRow {
  id: string
  label: string
  kind: 'school' | 'budget' | 'preference' | 'assistant' | 'privacy' | 'data' | 'help'
}

export const PROFILE_ARCHIVE: ProfileRow[] = [
  { id: 'p1', label: '留学与学校信息', kind: 'school' },
  { id: 'p2', label: '租房预算与需求', kind: 'budget' },
  { id: 'p3', label: '生活及合租偏好', kind: 'preference' },
]

export const PROFILE_ACTIVITIES: { id: string; label: string }[] = [
  { id: 'a1', label: '我的发布' },
  { id: 'a2', label: '我的互助' },
  { id: 'a3', label: '我的消息' },
]

export const PROFILE_SETTINGS: ProfileRow[] = [
  { id: 's1', label: '助手设置', kind: 'assistant' },
  { id: 's2', label: '授权与隐私', kind: 'privacy' },
  { id: 's3', label: '数据管理', kind: 'data' },
  { id: 's4', label: '帮助与反馈', kind: 'help' },
]

// 设计 token 与演示数据，全部来自 LifeLens Page 3 设计稿（code.js）
// 组件与交接页面仅作参考，这里只保留五个目标界面需要的数据。

export const COLORS = {
  ink: '#17202E',
  body: '#263447',
  muted: '#526174',
  quiet: '#738398',
  blue: '#185AC3',
  surface: '#FFFFFF',
  canvas: '#F5F7FB',
  tint: '#EAF1FF',
  border: '#D7DFE9',
  neutral: '#E3E7ED',
} as const

export type PlatformId = 'propertyguru' | 'maps' | 'xhs' | 'zhihu'

export interface Platform {
  id: PlatformId
  name: string
  purpose: string
  checked: boolean
  type: 'official' | 'experience'
}

// 四个检索来源，与 Page 3 来源行一致
// 检索来源 logo：四个真实品牌图标，按平台 ID 对应来源区四行
export const SOURCE_LOGOS: Record<PlatformId, string> = {
  propertyguru: new URL('./assets/source-propertyguru.png', import.meta.url).href,
  maps: new URL('./assets/source-onemap.png', import.meta.url).href,
  xhs: new URL('./assets/source-xhs.png', import.meta.url).href,
  zhihu: new URL('./assets/source-zhihu.png', import.meta.url).href,
}

export const PLATFORMS: Platform[] = [
  { id: 'propertyguru', name: 'PropertyGuru', purpose: '房源与租金', checked: true, type: 'official' },
  { id: 'maps', name: 'Google Maps', purpose: '交通与周边生活', checked: true, type: 'official' },
  { id: 'xhs', name: '小红书', purpose: '当地生活体验', checked: true, type: 'experience' },
  { id: 'zhihu', name: '知乎', purpose: '租房经验与知识库', checked: true, type: 'official' },
]

// README 中约定的虚构房源例句
export const SAMPLE_QUERY = '月租 1000 新币，靠近学校，有空调，先交 300 新币订金可以保留房源。'

// 识别结果：由后端 POST /api/analyze 返回，前端只负责展示，不自己编内容。
// B2 接接口时把 MOCK_ANALYSIS 换成接口响应即可（字段：summary / filters）。
export interface AnalysisResult {
  summary: string
  filters: { label: string; value: string }[]
}

export const MOCK_ANALYSIS: AnalysisResult = {
  summary:
    '你想找月租约 S$1,000、靠近学校、带空调的房源；对「先交 S$300 订金保留房源」的说法保持谨慎，付款前需核实出租方身份与书面条款。',
  filters: [
    { label: '预算', value: '约 S$1,000 / 月' },
    { label: '位置', value: '靠近学校 / 步行可达' },
    { label: '房型', value: '带空调' },
    { label: '风险点', value: '订金与付款前核实' },
  ],
}

// 二级界面：跨网站 / App 的检索结果（图片占位卡片）
export interface Listing {
  id: string
  detailId: string
  platform: PlatformId
  sourceName: string
  title: string
  price: string
  location: string
  size: string
  group: 'exact' | 'partial'
}

export const LISTINGS: Listing[] = [
  // 明确符合需求（默认展示 2 条，点「查看更多」展开）
  {
    id: 'pg-1', detailId: 'pg-1', platform: 'propertyguru', sourceName: 'PropertyGuru',
    title: '2-Bedroom Apartment', price: '$8,000', location: 'Clemanti', size: '30 m²', group: 'exact',
  },
  {
    id: 'pg-2', detailId: 'pg-1', platform: 'propertyguru', sourceName: 'PropertyGuru',
    title: '2-Bedroom Apartment', price: '$8,000', location: 'Clemanti', size: '30 m²', group: 'exact',
  },
  {
    id: 'pg-3', detailId: 'pg-1', platform: 'propertyguru', sourceName: 'PropertyGuru',
    title: '2-Bedroom Apartment', price: '$8,000', location: 'Clemanti', size: '30 m²', group: 'exact',
  },
  {
    id: 'map-1', detailId: 'map-1', platform: 'maps', sourceName: 'Google Maps',
    title: '2-Bedroom Apartment', price: '$8,000', location: 'Clemanti', size: '30 m²', group: 'exact',
  },
  // 部分符合信息
  {
    id: 'xhs-1', detailId: 'xhs-1', platform: 'xhs', sourceName: '小红书',
    title: '2-Bedroom Apartment', price: '$8,000', location: 'Clemanti', size: '30 m²', group: 'partial',
  },
  {
    id: 'zh-1', detailId: 'zh-1', platform: 'zhihu', sourceName: '知乎',
    title: '2-Bedroom Apartment', price: '$8,000', location: 'Clemanti', size: '30 m²', group: 'partial',
  },
  {
    id: 'map-2', detailId: 'map-1', platform: 'maps', sourceName: 'Google Maps',
    title: '2-Bedroom Apartment', price: '$8,000', location: 'Clemanti', size: '30 m²', group: 'partial',
  },
]

// 三级界面：分网站 / App 的详细界面信息
export interface SourceDetail {
  id: string
  platform: PlatformId
  sourceName: string
  kind: 'official' | 'experience'
  headline: string
  price: string
  badges: string[]
  facts: { label: string; value: string }[]
  notes: string[]
  sourceUrl: string
  buttonLabel: string
}

// Frame 8 · LifeLens 助手
export interface AssistantTool {
  id: string
  title: string
  subtitle: string
  icon: 'home' | 'chat' | 'file' | 'checklist'
}

export const ASSISTANT_TOOLS: AssistantTool[] = [
  { id: 'listing', title: '房源搜索', subtitle: '跨平台综合信息，\n辅助高效选房', icon: 'home' },
  { id: 'chat', title: '沟通分析', subtitle: '识别中介话术，\n减轻决策压力', icon: 'chat' },
  { id: 'contract', title: '合同鉴别', subtitle: '理解重要条款，\n规避潜在风险', icon: 'file' },
  { id: 'viewing', title: '看房辅助', subtitle: '发现信息盲区，\n生成检查清单', icon: 'checklist' },
]

// 用户在沟通分析中选择的本地截图：object URL 仅用于预览，不来自后端。
// 数组顺序即用户在上传页排好的顺序，结果页据此上下连续展示。
export interface ScreenshotImage {
  id: string
  name: string
  url: string
}

// WhatsApp 场景：模拟聊天中的助手表现，不属于产品本身
export interface ChatMessage {
  id: string
  from: 'me' | 'them'
  text: string
  time: string
}

export const WHATSAPP_MESSAGES: ChatMessage[] = [
  { id: 'm1', from: 'me', text: 'Hi! Is the common room at Clementi still available?', time: '20:11' },
  { id: 'm2', from: 'them', text: "Yes, it's still available. $950 per month, including Wi-Fi.", time: '20:12' },
  { id: 'm3', from: 'me', text: 'Sounds good! Would it be possible to arrange a viewing this weekend?', time: '20:13' },
  { id: 'm4', from: 'them', text: 'Sure, but there are two other students interested in the room.', time: '20:14' },
  { id: 'm5', from: 'them', text: "If you really want it, you can transfer a $300 deposit tonight. Otherwise, I can't guarantee it'll still be available this weekend.", time: '20:15' },
]

export interface WhatsAppInsight {
  id: string
  short: string
  title: string
}

// 筛选条件：value（蓝色数值）与 priority（Must / Prefer / Any）都由后端 AI 从用户需求中识别。
// 用户可以键入修改 value、点击修改 priority；前端只保存和展示，不自行推断。
export type FilterPriority = 'must' | 'prefer' | 'any'

export interface FilterItem {
  id: string
  label: string
  value: string
  priority: FilterPriority
}

export interface FilterGroup {
  id: string
  title: string
  items: FilterItem[]
}

export const FILTER_GROUPS: FilterGroup[] = [
  {
    id: 'budget-home',
    title: '预算与房型',
    items: [
      { id: 'budget', label: '预算范围', value: 'S$850–1,200', priority: 'must' },
      { id: 'area', label: '区域', value: 'Kent Ridge 周边', priority: 'prefer' },
      { id: 'room', label: '房型', value: '单人间', priority: 'must' },
      { id: 'movein', label: '入住', value: '12 月', priority: 'must' },
      { id: 'lease', label: '租期', value: '6 个月', priority: 'prefer' },
    ],
  },
  {
    id: 'commute',
    title: '通勤',
    items: [
      { id: 'destination', label: '学校或其他目的地', value: 'NUS', priority: 'must' },
      { id: 'duration', label: '通勤时长', value: '35 分钟内', priority: 'any' },
    ],
  },
]

// 提醒文案：每个位置的文字都由后端分析后传入，前端只按字段展示，不自己编写内容。
export interface WhatsAppReminderCopy {
  bubble: {
    headline: string
    detail: string
  }
  summaryTitle: string
  detailKicker: string
  detailTitle: string
  detailSubtitle: string
  insightFlag: string
  advice: string
  englishQuestion: string
  saveLabel: string
}

export const WHATSAPP_REMINDER_COPY: WhatsAppReminderCopy = {
  bubble: {
    headline: '别担心，这是中介常用话术',
    detail: '付款前还有3项信息值得确认',
  },
  summaryTitle: '3项信息值得确认',
  detailKicker: '当前房源 · Clementi',
  detailTitle: '让选择更清晰',
  detailSubtitle: '3项信息值得进一步确认',
  insightFlag: '信息缺口',
  advice: '建议询问 · 查看依据',
  englishQuestion: 'Could you let me know whether you live in the same unit?',
  saveLabel: '保存至房源档案',
}

export const WHATSAPP_INSIGHTS: WhatsAppInsight[] = [
  { id: 'i1', short: '房东是否同住？', title: '房东是否同住？' },
  { id: 'i2', short: '水电如何收费？', title: '水电费用如何计算？' },
  { id: 'i3', short: '具体烹饪限制？', title: '具体烹饪限制？' },
]

export const SOURCE_DETAILS: SourceDetail[] = [
  {
    id: 'pg-1',
    platform: 'propertyguru',
    sourceName: 'PropertyGuru',
    buttonLabel: 'Propertyguru Singapore',
    kind: 'official',
    headline: 'Kent Ridge 单人房 · 12 月入住',
    price: 'S$1,000 / 月',
    badges: ['房源信息', '官方资料'],
    facts: [
      { label: '月租', value: 'S$1,000' },
      { label: '房型', value: '单人房 · 带空调' },
      { label: '入住', value: '12 月可入住' },
      { label: '通勤', value: '步行 15 分钟到 NUS' },
      { label: '水电', value: '未注明' },
    ],
    notes: ['页面未写明水电是否包含，建议向出租方确认。', '「先交订金保留房源」的说法需核实出租方身份与看房安排。'],
    sourceUrl: 'propertyguru.com.sg',
  },
  {
    id: 'map-1',
    platform: 'maps',
    sourceName: 'Google Maps',
    buttonLabel: 'Google Map',
    kind: 'official',
    headline: 'Kent Ridge 通勤与生活圈',
    price: '步行 15 分钟',
    badges: ['交通与周边', '官方资料'],
    facts: [
      { label: '到 NUS', value: '步行约 15 分钟' },
      { label: '地铁', value: 'CC21 Kent Ridge 站' },
      { label: '餐饮', value: '周边 8 分钟有食阁' },
      { label: '超市', value: '步行 6 分钟' },
    ],
    notes: ['路线与时间为地图估算，实际以现场为准。'],
    sourceUrl: 'maps.google.com',
  },
  {
    id: 'xhs-1',
    platform: 'xhs',
    sourceName: '小红书',
    buttonLabel: '小红书',
    kind: 'experience',
    headline: 'NUS 租房避坑 · 我的真实经历',
    price: '经验分享',
    badges: ['生活体验', '经验分享'],
    facts: [
      { label: '作者', value: '在坡留学生' },
      { label: '主题', value: '预付订金前先核实' },
      { label: '类型', value: '个人经验，非官方规定' },
    ],
    notes: ['这是个人经历分享，仅作参考，不能替代官方资料。', '建议核对房东身份、看房安排与书面条款。'],
    sourceUrl: 'xiaohongshu.com',
  },
  {
    id: 'zh-1',
    platform: 'zhihu',
    sourceName: '知乎',
    buttonLabel: '知乎',
    kind: 'official',
    headline: '新加坡租房订金怎么核实？',
    price: '知识与经验',
    badges: ['知识经验', '官方资料'],
    facts: [
      { label: '核心建议', value: '核实出租方身份与看房安排' },
      { label: '付款前', value: '确认书面条款与费用明细' },
      { label: '类型', value: '经验性知识整理' },
    ],
    notes: ['涉及中介身份时，以新加坡官方机构资料为准。'],
    sourceUrl: 'zhihu.com',
  },
]
