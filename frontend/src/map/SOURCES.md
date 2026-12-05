## 地点与底图

地图在线加载新加坡土地管理局（Singapore Land Authority）的 [OneMap](https://www.onemap.gov.sg/) 底图。[API 使用条款](https://www.onemap.gov.sg/legal/apitermsofservice.html)

地点坐标及地点英文名来自 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，使用 [BBBike 的新加坡数据摘录](https://download.bbbike.org/osm/bbbike/Singapore/)（2026-11-28 版）。本目录的 areas.json 和 places.json 地点数据按 [Open Data Commons Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。id 前缀 n、w、r 分别对应 OSM 的节点、路径和关系。图中区域标记代表区域参考点，部分片区使用同名站点作为参考，界面会标明。设施为留存于本机的地点选录，距离按两点直线估算。

Google Maps 链接按用户选择的坐标打开地点或公共交通路线。

生活互助的街道、楼宇、邮编及坐标来自新加坡土地管理局 OneMap，按[新加坡开放数据许可](https://www.onemap.gov.sg/legal/opendatalicence.html)使用。地址索引采用 [2026 年 9 月的公开 CSV 快照](https://github.com/shahrizal18/singapore_postal_code/blob/de23303ee41ea38c84500f64c6622ec76cdce43b/sg_postal_codes.csv)，每个邮编保留一条记录。`sg-addresses.tsv.gz` 按邮编排序，每行依次存放六位邮编、门牌和街道、楼名、纬度、经度，以制表符分隔。检索与附近地址距离计算均在设备上进行。
