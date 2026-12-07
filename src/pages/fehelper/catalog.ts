/** FeHelper 工具清单：名称/简介截取自扩展自身的 background/tools.js，
 *  分类沿用扩展 options 页的 TOOL_CATEGORIES（color-picker / grid-ruler 是
 *  内容脚本类工具，没有独立页面，列表里会自动跳过）。 */

export type FeHelperCategory =
  | 'dev'
  | 'encode'
  | 'image'
  | 'productivity'
  | 'calculator'
  | 'other';

export interface FeHelperMeta {
  key: string;
  name: string;
  tip: string;
  badge: string;
  category: FeHelperCategory;
}

export const FEHELPER_CATEGORIES: { key: FeHelperCategory; label: string }[] = [
  { key: 'dev', label: '开发工具' },
  { key: 'encode', label: '编解码' },
  { key: 'image', label: '图像处理' },
  { key: 'productivity', label: '效率工具' },
  { key: 'calculator', label: '计算工具' },
  { key: 'other', label: '其他工具' },
];

export const FEHELPER_CATALOG: FeHelperMeta[] = [
  {
    key: 'json-format',
    name: 'Json美化工具',
    tip: '页面自动检测并格式化、手动格式化、乱码解码、排序、BigInt、编辑、下载、皮肤定制等',
    badge: 'J',
    category: 'dev',
  },
  {
    key: 'json-diff',
    name: '文本/JSON Diff',
    tip: '支持文本 Diff、JSON 结构化比对，也支持代码、日志、Markdown 的按行对比',
    badge: 'JD',
    category: 'dev',
  },
  {
    key: 'code-beautify',
    name: '代码美化工具',
    tip: '支持多语言的代码美化，包括 Javascript、CSS、HTML、XML、SQL，且会陆续支持更多格式',
    badge: 'FMT',
    category: 'dev',
  },
  {
    key: 'code-compress',
    name: '代码压缩工具',
    tip: 'Web开发用，提供简单的代码压缩功能，支持HTML、Javascript、CSS代码压缩',
    badge: 'MIN',
    category: 'dev',
  },
  {
    key: 'source-map',
    name: 'Source Map 解析',
    tip: '从 .map 文件、链接或 JSON 定位生成代码对应的原始行列，查看内嵌源码',
    badge: 'SM',
    category: 'dev',
  },
  {
    key: 'postman',
    name: '简易Postman',
    tip: '开发过程中的接口调试工具，支持GET/POST/HEAD请求方式，且支持JSON内容自动格式化',
    badge: 'API',
    category: 'dev',
  },
  {
    key: 'websocket',
    name: 'Websocket工具',
    tip: '支持对Websocket接口的抓包测试，包括ws服务的连接测试、消息发送测试、结果分析等',
    badge: 'WS',
    category: 'dev',
  },
  {
    key: 'regexp',
    name: '正则公式速查',
    tip: '支持 JavaScript / Python / PHP / Java 等语言的正则速查，包含验证类、提取类、替换类、格式化类、特殊字符类、编程相关等常用正则表达式',
    badge: 'RE',
    category: 'dev',
  },
  {
    key: 'page-timing',
    name: '网站性能优化',
    tip: '全面分析网页性能指标，包括核心Web指标(LCP/FID/CLS)、资源加载性能、内存使用、长任务监控等，并提供针对性的优化建议',
    badge: 'PERF',
    category: 'dev',
  },
  {
    key: 'en-decode',
    name: '信息编码转换',
    tip: '支持多格式的信息编解码，如Unicode、UTF-8、UTF-16、URL、Base64、MD5、Hex、Gzip等',
    badge: 'ENC',
    category: 'encode',
  },
  {
    key: 'json-toon',
    name: 'JSON / TOON 转换',
    tip: '本地双向转换 JSON 与 TOON，支持嵌套对象、数组和表格数组',
    badge: 'TN',
    category: 'encode',
  },
  {
    key: 'curl-python',
    name: 'curl 转 Python',
    tip: '将 curl 请求转换为 Python requests 代码，支持常用请求头、认证和请求体',
    badge: 'PY',
    category: 'encode',
  },
  {
    key: 'trans-radix',
    name: '进制转换工具',
    tip: '支持2进制到36进制数据之间的任意转换，比如：10进制转2进制，8进制转16进制，等等',
    badge: 'HEX',
    category: 'encode',
  },
  {
    key: 'timestamp',
    name: '时间(戳)转换',
    tip: '本地化时间与时间戳之间的相互转换，支持秒/毫秒、支持世界时区切换、各时区时钟展示等',
    badge: 'TS',
    category: 'encode',
  },
  {
    key: 'trans-color',
    name: '颜色转换工具',
    tip: '支持HEX颜色到RGB格式的互转，比如HEX颜色「#43ad7f」转RGB后为「rgb(67, 173, 127)」',
    badge: 'RGB',
    category: 'encode',
  },
  {
    key: 'qr-code',
    name: '二维码/解码',
    tip: '支持自定义颜色和icon的二维码生成器，并且支持多种模式的二维码解码，包括截图后粘贴解码',
    badge: 'QR',
    category: 'image',
  },
  {
    key: 'image-base64',
    name: '图片与 Base64 互转',
    tip: '图片转Base64支持文件、链接和截图粘贴；Base64转图片支持预览和下载',
    badge: 'IMG',
    category: 'image',
  },
  {
    key: 'svg-converter',
    name: 'SVG转为图片',
    tip: '支持SVG文件转换为PNG、JPG、WEBP等格式，可自定义输出尺寸，支持文件拖放和URL导入',
    badge: 'SVG',
    category: 'image',
  },
  {
    key: 'chart-maker',
    name: '图表制作工具',
    tip: '快速制作各类数据可视化图表，支持柱状图、折线图、饼图等多种图表类型，可导出为图片格式',
    badge: '图',
    category: 'image',
  },
  {
    key: 'poster-maker',
    name: '海报快速生成',
    tip: '快速创建营销推广海报，支持朋友圈、小红书等多种模板，可自定义文字、图片和配色',
    badge: 'POST',
    category: 'image',
  },
  {
    key: 'screenshot',
    name: '网页截屏工具',
    tip: '可对任意网页进行截屏，支持可视区域截屏、全网页滚动截屏，最终结果可预览后再保存',
    badge: 'CAP',
    category: 'image',
  },
  {
    key: 'color-picker',
    name: '页面取色工具',
    tip: '可直接在网页上针对任意元素进行色值采集，将光标移动到需要取色的位置，单击确定即可',
    badge: 'CLR',
    category: 'image',
  },
  {
    key: 'aiagent',
    name: 'AI(智能助手)',
    tip: '由AI强力支撑的超智能对话工具，可以让它帮你写代码、改代码、做方案设计、查资料、做分析等',
    badge: 'AI',
    category: 'productivity',
  },
  {
    key: 'sticky-notes',
    name: '我的便签笔记',
    tip: '方便快捷的浏览器便签笔记工具，支持创建目录对笔记进行分类管理，笔记支持一键导出/导入',
    badge: 'NOTE',
    category: 'productivity',
  },
  {
    key: 'html2markdown',
    name: 'Markdown转换',
    tip: 'Markdown编写/预览工具，支持HTML片段直接转Markdown，支持将内容以PDF格式进行下载',
    badge: 'MD',
    category: 'productivity',
  },
  {
    key: 'page-monkey',
    name: '网页油猴工具',
    tip: '自行配置页面匹配规则、编写Hack脚本，实现网页Hack，如页面自动刷新、自动抢票等',
    badge: 'PM',
    category: 'productivity',
  },
  {
    key: 'crontab',
    name: 'Crontab工具',
    tip: '一个简易的Crontab生成工具，支持随机生成Demo，编辑过程中，分时日月周会高亮提示',
    badge: 'CRON',
    category: 'calculator',
  },
  {
    key: 'loan-rate',
    name: '贷(还)款利率',
    tip: '贷款或还款利率的计算器，按月呈现还款计划；并支持按还款额反推贷款实际利率',
    badge: '$',
    category: 'calculator',
  },
  {
    key: 'password',
    name: '随机密码生成',
    tip: '将各种字符进行随机组合生成密码，可以由数字、大小写字母、特殊符号组成，支持指定长度',
    badge: 'PW',
    category: 'calculator',
  },
  {
    key: 'uuid-gen',
    name: 'UUID/ID生成器',
    tip: '生成 UUID v4、Twitter Snowflake 风格雪花 ID、NanoID、ULID，并支持解析雪花 ID 各字段',
    badge: 'ID',
    category: 'calculator',
  },
  {
    key: 'totp-auth',
    name: '2FA 动态口令',
    tip: '本地生成 TOTP 双因素认证动态码，支持 Base32 密钥和 otpauth:// URI 导入',
    badge: '2FA',
    category: 'calculator',
  },
  {
    key: 'byte-unit',
    name: '存储单位转换',
    tip: '支持 B、KB、MB、GB、TB 之间的双向换算，适合文件大小和容量说明场景',
    badge: 'SIZE',
    category: 'other',
  },
  {
    key: 'devtools',
    name: 'FH开发者工具',
    tip: '以开发平台的思想，FeHelper支持用户进行本地开发，将自己的插件功能集成进FH工具市场',
    badge: 'DEV',
    category: 'other',
  },
  {
    key: 'mock-data',
    name: '数据Mock工具',
    tip: '快速生成各种测试数据，支持个人信息、商业数据、技术数据等多种类型，可自定义字段和输出格式',
    badge: 'MOCK',
    category: 'other',
  },
  {
    key: 'naotu',
    name: '便捷思维导图',
    tip: '轻量便捷，随想随用，支持自动保存、本地数据存储、批量数据导入导出、图片格式下载等',
    badge: 'MAP',
    category: 'other',
  },
  {
    key: 'grid-ruler',
    name: '网页栅格标尺',
    tip: 'Web开发用，横竖两把尺子，以10px为单位，用以检测&校准当前网页的栅格对齐率',
    badge: 'GRID',
    category: 'other',
  },
  {
    key: 'excel2json',
    name: 'Excel转JSON',
    tip: '将Excel或CVS中的数据，直接转换成为结构化数据，如JSON、XML、MySQL、PHP等（By @hpng）',
    badge: 'XLS',
    category: 'other',
  },
  {
    key: 'datetime-calc',
    name: '时间戳计算器',
    tip: '支持多种时间格式解析、批量转换、时区转换、数据库格式生成等高级时间处理功能',
    badge: 'TIME',
    category: 'other',
  },
];
