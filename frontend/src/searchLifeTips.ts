export type LifeTip = {
  title: string
  text: string
  url: string
}

// Short editorial summaries of the linked Zhihu posts, available as soon as a search starts.
export const singaporeLifeTips: LifeTip[] = [
  {
    title: '坐巴士，快到站时记得按铃',
    text: '下一站就是目的地时，按一下扶手旁的停车铃。下车前还要再刷一次卡。',
    url: 'https://zhuanlan.zhihu.com/p/1929431996473508994',
  },
  {
    title: '雨天去车站，留意有顶的走廊',
    text: '不少组屋和车站之间有遮雨走廊。看房时沿路走一次，就知道哪一段还得撑伞。',
    url: 'https://zhuanlan.zhihu.com/p/1998429397120726413',
  },
  {
    title: '第一次去看房，可以用邮编导航',
    text: '约时间时顺手问一句房子的邮编。把邮编输进地图，就能先看下车后还要走多远。',
    url: 'https://zhuanlan.zhihu.com/p/1985653419676021313',
  },
  {
    title: '点南洋咖啡，少糖怎么说？',
    text: '在咖啡摊点单，Kopi 是咖啡，Siew Dai 是少糖。两句连起来，就能点一杯少糖咖啡。',
    url: 'https://zhuanlan.zhihu.com/p/413585282',
  },
  {
    title: '摊主问「吃还是包」，怎么答？',
    text: '在食阁听到这句话，摊主是在问堂食还是打包。想带回宿舍，回答一个「包」就行。',
    url: 'https://zhuanlan.zhihu.com/p/1907524634909311109',
  },
  {
    title: '刚搬家，去哪儿补满冰箱？',
    text: '买菜可以先找附近的 FairPrice 或昇菘超市。想买熟悉的中国零食，再逛逛思佳客。',
    url: 'https://zhuanlan.zhihu.com/p/672407252',
  },
  {
    title: '在 NUS，午饭和自习可以安排在同一站',
    text: '有 NUS 同学会搭校车去 UTown。那里既有食堂也有自习空间，吃过午饭就能接着复习。',
    url: 'https://zhuanlan.zhihu.com/p/433789561',
  },
  {
    title: '在南大做小组作业，去哪儿讨论？',
    text: '南洋理工的李伟南图书馆有小组讨论隔间。想自己安静读书，也可以找找窗边的座位。',
    url: 'https://www.zhihu.com/question/570576626/answer/2790180889',
  },
  {
    title: '周末想尝娘惹菜，可以去加东',
    text: '加东（Katong）和如切（Joo Chiat）一带以娘惹菜闻名。周末约饭，可以从这两个街区找起。',
    url: 'https://www.zhihu.com/question/1955255493195986333/answer/1991112946781270144',
  },
  {
    title: '沿东海岸骑车，在哪儿收尾？',
    text: '从滨海堤坝往东海岸公园骑，累了就沿途歇脚。可以把东海岸 Lagoon Food Village 当作晚饭那一站。',
    url: 'https://www.zhihu.com/question/1993278160767309660/answer/1993446595530888795',
  },
  {
    title: '天气很热，上课也用得上薄外套',
    text: '从闷热的室外走进冷气房，体感会差很多。包里塞件轻薄外套，久坐上课或自习时就用得上。',
    url: 'https://www.zhihu.com/question/287320870/answer/2063210493985175149',
  },
  {
    title: '看临街的卧室，听一听窗外',
    text: '一位住在新加坡的答主提到，在家也常听见马路声。看房时可以开窗、关窗各听一会儿。',
    url: 'https://www.zhihu.com/question/29286610/answer/3215020024',
  },
]

const batchSize = 2
const storageKey = 'lifelens.search.life-tip-rotation.v1'
type Rotation = { seen: string[]; last: string[] }
let unsavedRotation: Rotation | undefined

function readRotation(): Rotation {
  if (unsavedRotation) return unsavedRotation
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null')
    if (Array.isArray(saved?.seen) && Array.isArray(saved.last)) {
      return { seen: saved.seen, last: saved.last.slice(-batchSize) }
    }
  } catch { /* The current tab can still rotate tips without browser storage. */ }
  return { seen: [], last: [] }
}

export function drawLifeTips(): LifeTip[] {
  const { seen, last } = readRotation()
  const used = new Set(seen)
  const skip = new Set(last)
  const batch: LifeTip[] = []
  while (batch.length < batchSize) {
    const eligible = singaporeLifeTips.filter(tip => !skip.has(tip.url))
    let remaining = eligible.filter(tip => !used.has(tip.url))
    if (!remaining.length) {
      used.clear()
      remaining = eligible
    }
    const tip = remaining[Math.floor(Math.random() * remaining.length)]
    batch.push(tip)
    skip.add(tip.url)
    used.add(tip.url)
  }
  const next = { seen: [...used], last: batch.map(tip => tip.url) }
  try {
    localStorage.setItem(storageKey, JSON.stringify(next))
    unsavedRotation = undefined
  } catch {
    unsavedRotation = next
  }
  return batch
}
