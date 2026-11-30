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
export const PLATFORMS: Platform[] = [
  { id: 'propertyguru', name: 'PropertyGuru', purpose: '房源与租金', checked: true, type: 'official' },
  { id: 'maps', name: 'Google Maps', purpose: '交通与周边生活', checked: false, type: 'official' },
  { id: 'xhs', name: '小红书', purpose: '当地生活体验', checked: false, type: 'experience' },
  { id: 'zhihu', name: '知乎', purpose: '知识与经验', checked: true, type: 'official' },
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
  { id: 'listing', title: '房源分析', subtitle: '发现信息盲区', icon: 'home' },
  { id: 'chat', title: '沟通分析', subtitle: '识别决策压力', icon: 'chat' },
  { id: 'contract', title: '合同鉴别', subtitle: '理解重要条款', icon: 'file' },
  { id: 'viewing', title: '看房辅助', subtitle: '生成检查清单', icon: 'checklist' },
]

export interface RecentAlert {
  id: string
  category: string
  title: string
  detail: string
}

export const RECENT_ALERTS: RecentAlert[] = [
  { id: 'a1', category: '决策压力', title: '付款前值得确认', detail: '中介提出限时支付订金的要求。' },
  { id: 'a2', category: '信息盲区', title: '房东是否同住？', detail: '当前房源未提供该信息。' },
]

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
