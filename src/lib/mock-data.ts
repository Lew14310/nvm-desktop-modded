/**
 * Mock 数据生成：字段字典 + 生成器 + 自定义规则 + 四种输出格式。
 *
 * 行为对齐 FeHelper 的「数据Mock工具」（扩展 2026.12.29 版）：
 * 同样的中文姓名/公司/地址字典、同样的 28 个字段与取值形态、同样的
 * JSON / CSV / SQL INSERT / XML 输出。补充了一处它没做完的东西 ——
 * 原版的「生成规则」输入框是死的（只按类型生成，rule 从来没被读过），
 * 这里把规则真正解析掉，见 `parseRule` 与各 `generate*ByRule`。
 */

/* ------------------------------- 字典 ------------------------------- */

const SURNAMES = [
  '王',
  '李',
  '张',
  '刘',
  '陈',
  '杨',
  '赵',
  '黄',
  '周',
  '吴',
  '徐',
  '孙',
  '胡',
  '朱',
  '高',
  '林',
  '何',
  '郭',
  '马',
  '罗',
  '梁',
  '宋',
  '郑',
  '谢',
  '韩',
  '唐',
  '冯',
  '于',
  '董',
  '萧',
];

const GIVEN_NAMES = [
  '伟',
  '芳',
  '娜',
  '秀英',
  '敏',
  '静',
  '丽',
  '强',
  '磊',
  '军',
  '洋',
  '勇',
  '艳',
  '杰',
  '娟',
  '涛',
  '明',
  '超',
  '秀兰',
  '霞',
  '平',
  '刚',
  '桂英',
  '永',
  '健',
  '鑫',
  '帅',
  '莉',
  '凯',
  '浩',
  '宇',
  '琳',
  '雅',
  '欣',
  '晨',
  '阳',
  '雪',
  '晴',
  '萌',
  '悦',
];

const COMPANY_PREFIXES = [
  '阿里巴巴',
  '腾讯',
  '百度',
  '京东',
  '美团',
  '字节跳动',
  '滴滴',
  '小米',
  '华为',
  '网易',
  '新浪',
  '搜狐',
  '爱奇艺',
  '快手',
  '拼多多',
  '携程',
  '途牛',
  '去哪儿',
  '58同城',
  '赶集网',
  '优酷',
  '土豆',
  '乐视',
  '暴风',
  '金山',
  '猎豹',
  '360',
  '蚂蚁金服',
  '陆金所',
  '恒生电子',
  '同花顺',
  '东方财富',
];

const COMPANY_SUFFIXES = [
  '有限公司',
  '股份有限公司',
  '科技有限公司',
  '贸易有限公司',
  '实业有限公司',
  '投资有限公司',
  '集团有限公司',
  '控股有限公司',
  '发展有限公司',
  '建设有限公司',
  '咨询有限公司',
  '服务有限公司',
];

const DEPARTMENTS = [
  '技术部',
  '产品部',
  '运营部',
  '市场部',
  '销售部',
  '人事部',
  '财务部',
  '行政部',
  '法务部',
  '客服部',
  '设计部',
  '测试部',
  '运维部',
  '数据部',
  '商务部',
  '品牌部',
  '公关部',
  '投资部',
];

const POSITIONS = [
  '前端工程师',
  '后端工程师',
  '全栈工程师',
  '移动端工程师',
  'DevOps工程师',
  '产品经理',
  '项目经理',
  '技术经理',
  '运营专员',
  '市场专员',
  'UI设计师',
  'UX设计师',
  '测试工程师',
  '数据分析师',
  '算法工程师',
  '架构师',
  'CTO',
  'CEO',
  'COO',
  'CFO',
  '总监',
  '主管',
  '专员',
];

const PROVINCES = [
  '北京市',
  '上海市',
  '天津市',
  '重庆市',
  '河北省',
  '山西省',
  '辽宁省',
  '吉林省',
  '黑龙江省',
  '江苏省',
  '浙江省',
  '安徽省',
  '福建省',
  '江西省',
  '山东省',
  '河南省',
  '湖北省',
  '湖南省',
  '广东省',
  '海南省',
  '四川省',
  '贵州省',
  '云南省',
  '陕西省',
  '甘肃省',
  '青海省',
  '内蒙古自治区',
  '广西壮族自治区',
  '西藏自治区',
  '宁夏回族自治区',
  '新疆维吾尔自治区',
  '香港特别行政区',
  '澳门特别行政区',
];

const CITIES = [
  '北京',
  '上海',
  '广州',
  '深圳',
  '杭州',
  '南京',
  '武汉',
  '成都',
  '西安',
  '郑州',
  '青岛',
  '大连',
  '宁波',
  '厦门',
  '福州',
  '长沙',
  '济南',
  '重庆',
  '天津',
  '苏州',
  '无锡',
  '石家庄',
  '太原',
  '沈阳',
  '长春',
  '哈尔滨',
  '合肥',
  '南昌',
  '昆明',
  '贵阳',
  '兰州',
  '银川',
];

const DISTRICTS = [
  '朝阳区',
  '海淀区',
  '西城区',
  '东城区',
  '丰台区',
  '石景山区',
];

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:89.0) Gecko/20100101 Firefox/89.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.1.1 Safari/605.1.15',
];

const MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'text/html',
  'text/css',
  'text/javascript',
  'text/plain',
  'text/csv',
  'application/json',
  'application/xml',
  'application/pdf',
  'application/zip',
  'video/mp4',
  'video/webm',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
];

const FILE_EXTENSIONS = [
  'jpg',
  'png',
  'gif',
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'txt',
  'csv',
  'json',
  'xml',
  'zip',
  'rar',
  'mp4',
  'avi',
  'mov',
  'mp3',
  'wav',
  'html',
  'css',
  'js',
];

const DOMAIN_SUFFIXES = [
  'com',
  'cn',
  'net',
  'org',
  'edu',
  'gov',
  'mil',
  'int',
  'com.cn',
  'net.cn',
  'org.cn',
  'edu.cn',
  'gov.cn',
];

const EMAIL_DOMAINS = [
  'gmail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  '163.com',
  '126.com',
  'qq.com',
  'sina.com',
  'sohu.com',
  'foxmail.com',
  'aliyun.com',
  'yeah.net',
  'vip.sina.com',
  'vip.163.com',
];

const PHONE_PREFIXES = [
  '130',
  '131',
  '132',
  '133',
  '134',
  '135',
  '136',
  '137',
  '138',
  '139',
  '150',
  '151',
  '152',
  '153',
  '155',
  '156',
  '157',
  '158',
  '159',
  '180',
  '181',
  '182',
  '183',
  '184',
  '185',
  '186',
  '187',
  '188',
  '189',
];

const CARDS_BANK = ['6225', '6222', '6228', '6229', '6227', '6223', '6226'];
const CARDS_CREDIT = ['4', '5', '6'];
const CURRENCIES = [
  'CNY',
  'USD',
  'EUR',
  'JPY',
  'GBP',
  'AUD',
  'CAD',
  'CHF',
  'HKD',
  'SGD',
];
const DOMAIN_HOSTS = [
  'example.com',
  'test.com',
  'demo.com',
  'sample.org',
  'mock.net',
];
const URL_PATHS = [
  '/',
  '/home',
  '/about',
  '/contact',
  '/products',
  '/services',
  '/blog',
];

const CHARS_ALPHA = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const CHARS_DIGITS = '0123456789';
const CHARS_ALNUM = `${CHARS_ALPHA}${CHARS_DIGITS}`;
const CHARS_HEX = '0123456789ABCDEF';
const CHARS_PASSWORD = `${CHARS_ALNUM}!@#$%^&*`;
/** 约 250 个高频汉字，够拼出像样的中文假数据 */
const CHARS_CJK =
  '的一是了我不人在他有这个上们来到时大地为子中你说生国年着就那和要她出也得里后自以会家可下而过天去能对小多然于心学么之都好看起发当没成只如事把还用第样道想作种开美总从无情己面最女但现前些所同日手又行意动方期它头经长儿回位分爱老因很给名法间斯知世什两次使身者被高已亲其进此话常与活正感';

/* ----------------------------- 字段定义 ----------------------------- */

export const MOCK_GROUPS = ['personal', 'business', 'technical'] as const;
export type MockGroup = (typeof MOCK_GROUPS)[number];

export type MockFieldId =
  | 'name'
  | 'email'
  | 'phone'
  | 'idCard'
  | 'gender'
  | 'age'
  | 'birthday'
  | 'address'
  | 'company'
  | 'department'
  | 'position'
  | 'salary'
  | 'bankCard'
  | 'creditCard'
  | 'price'
  | 'currency'
  | 'uuid'
  | 'ip'
  | 'mac'
  | 'userAgent'
  | 'url'
  | 'domain'
  | 'password'
  | 'token'
  | 'color'
  | 'timestamp'
  | 'filename'
  | 'mimeType';

export interface MockFieldDef {
  id: MockFieldId;
  group: MockGroup;
  /** i18n key */
  label: string;
}

export const MOCK_FIELDS: MockFieldDef[] = [
  { id: 'name', group: 'personal', label: 'Mock-Field-Name' },
  { id: 'email', group: 'personal', label: 'Mock-Field-Email' },
  { id: 'phone', group: 'personal', label: 'Mock-Field-Phone' },
  { id: 'idCard', group: 'personal', label: 'Mock-Field-IdCard' },
  { id: 'gender', group: 'personal', label: 'Mock-Field-Gender' },
  { id: 'age', group: 'personal', label: 'Mock-Field-Age' },
  { id: 'birthday', group: 'personal', label: 'Mock-Field-Birthday' },
  { id: 'address', group: 'personal', label: 'Mock-Field-Address' },
  { id: 'company', group: 'business', label: 'Mock-Field-Company' },
  { id: 'department', group: 'business', label: 'Mock-Field-Department' },
  { id: 'position', group: 'business', label: 'Mock-Field-Position' },
  { id: 'salary', group: 'business', label: 'Mock-Field-Salary' },
  { id: 'bankCard', group: 'business', label: 'Mock-Field-BankCard' },
  { id: 'creditCard', group: 'business', label: 'Mock-Field-CreditCard' },
  { id: 'price', group: 'business', label: 'Mock-Field-Price' },
  { id: 'currency', group: 'business', label: 'Mock-Field-Currency' },
  { id: 'uuid', group: 'technical', label: 'Mock-Field-Uuid' },
  { id: 'ip', group: 'technical', label: 'Mock-Field-Ip' },
  { id: 'mac', group: 'technical', label: 'Mock-Field-Mac' },
  { id: 'userAgent', group: 'technical', label: 'Mock-Field-UserAgent' },
  { id: 'url', group: 'technical', label: 'Mock-Field-Url' },
  { id: 'domain', group: 'technical', label: 'Mock-Field-Domain' },
  { id: 'password', group: 'technical', label: 'Mock-Field-Password' },
  { id: 'token', group: 'technical', label: 'Mock-Field-Token' },
  { id: 'color', group: 'technical', label: 'Mock-Field-Color' },
  { id: 'timestamp', group: 'technical', label: 'Mock-Field-Timestamp' },
  { id: 'filename', group: 'technical', label: 'Mock-Field-Filename' },
  { id: 'mimeType', group: 'technical', label: 'Mock-Field-MimeType' },
];

export interface MockTemplate {
  id: string;
  label: string;
  fields: MockFieldId[];
}

export const MOCK_TEMPLATES: MockTemplate[] = [
  {
    id: 'user',
    label: 'Mock-Template-User',
    fields: ['name', 'email', 'phone', 'gender', 'age', 'address'],
  },
  {
    id: 'employee',
    label: 'Mock-Template-Employee',
    fields: [
      'name',
      'email',
      'phone',
      'company',
      'department',
      'position',
      'salary',
    ],
  },
  {
    id: 'product',
    label: 'Mock-Template-Product',
    fields: ['name', 'price', 'currency', 'uuid', 'timestamp'],
  },
  {
    id: 'order',
    label: 'Mock-Template-Order',
    fields: ['uuid', 'name', 'email', 'phone', 'address', 'price', 'timestamp'],
  },
  {
    id: 'api',
    label: 'Mock-Template-Api',
    fields: ['uuid', 'token', 'ip', 'userAgent', 'timestamp'],
  },
];

/* ------------------------------ 随机工具 ------------------------------ */

const randomInt = (min: number, max: number) =>
  Math.floor(Math.random() * (max - min + 1)) + min;

const randomFloat = (min: number, max: number, decimals = 2) => {
  const value = Math.random() * (max - min) + min;
  return Number(value.toFixed(decimals));
};

const randomChoice = <T>(list: readonly T[]): T =>
  list[Math.floor(Math.random() * list.length)];

const randomString = (length: number, charset: string = CHARS_ALNUM) => {
  let out = '';
  for (let index = 0; index < length; index += 1) {
    out += charset.charAt(Math.floor(Math.random() * charset.length));
  }
  return out;
};

const pad2 = (value: number) => String(value).padStart(2, '0');

/* ------------------------------ 生成器 ------------------------------ */

const generateName = () =>
  randomChoice(SURNAMES) +
  Array.from({ length: Math.random() > 0.7 ? 2 : 1 }, () =>
    randomChoice(GIVEN_NAMES),
  ).join('');

const generateEmail = () =>
  `${randomString(randomInt(6, 12))}@${randomChoice(EMAIL_DOMAINS)}`;

const generatePhone = () =>
  randomChoice(PHONE_PREFIXES) + randomString(8, CHARS_DIGITS);

const generateIdCard = () => {
  const area = randomChoice([
    '110000',
    '120000',
    '130000',
    '140000',
    '150000',
    '210000',
    '220000',
    '230000',
  ]);
  const year = randomInt(1970, 2000);
  const birth = `${year}${pad2(randomInt(1, 12))}${pad2(randomInt(1, 28))}`;
  const serial = String(randomInt(100, 999));
  const check = randomChoice([
    '0',
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
    '9',
    'X',
  ]);
  return `${area.substring(0, 6)}${birth}${serial}${check}`;
};

const generateGender = () => (Math.random() > 0.5 ? '男' : '女');
const generateAge = () => randomInt(18, 65);
const generateBirthday = () =>
  `${randomInt(1960, 2005)}-${pad2(randomInt(1, 12))}-${pad2(randomInt(1, 28))}`;

const generateAddress = () =>
  `${randomChoice(PROVINCES)}${randomChoice(CITIES)}${randomChoice(DISTRICTS)}` +
  `${randomString(2, '一二三四五六七八九十')}街道${randomInt(1, 999)}号`;

const generateCompany = () =>
  randomChoice(COMPANY_PREFIXES) + randomChoice(COMPANY_SUFFIXES);
const generateSalary = () => randomInt(5000, 50000);
const generateBankCard = () =>
  randomChoice(CARDS_BANK) + randomString(12, CHARS_DIGITS);
const generateCreditCard = () =>
  randomChoice(CARDS_CREDIT) + randomString(15, CHARS_DIGITS);
const generatePrice = () => randomFloat(0.01, 9999.99);

const generateUuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const value = (Math.random() * 16) | 0;
    return (char === 'x' ? value : (value & 0x3) | 0x8).toString(16);
  });

const generateIp = () =>
  `${randomInt(1, 255)}.${randomInt(0, 255)}.${randomInt(0, 255)}.${randomInt(1, 255)}`;

const generateMac = () =>
  Array.from({ length: 6 }, () => randomString(2, CHARS_HEX)).join(':');

const generateUrl = () =>
  `${randomChoice(['http', 'https'])}://${randomChoice(DOMAIN_HOSTS)}${randomChoice(URL_PATHS)}`;

const generateDomain = () =>
  `${randomString(randomInt(5, 15))}.${randomChoice(DOMAIN_SUFFIXES)}`;
const generatePassword = () => randomString(randomInt(8, 16), CHARS_PASSWORD);
const generateToken = () => randomString(32, CHARS_ALNUM);
const generateColor = () => `#${randomString(6, CHARS_HEX)}`;

/** 以「现在」为中心前后各一年 */
const generateTimestamp = () =>
  Date.now() + randomInt(-31_536_000_000, 31_536_000_000);

const generateFilename = () =>
  `${randomString(randomInt(5, 15))}.${randomChoice(FILE_EXTENSIONS)}`;

/** 2020-01-01 至今 */
const generateDate = () => {
  const start = new Date(2020, 0, 1).getTime();
  const now = Date.now();
  return new Date(start + Math.random() * (now - start))
    .toISOString()
    .slice(0, 10);
};

const FIELD_GENERATORS: Record<MockFieldId, () => unknown> = {
  name: generateName,
  email: generateEmail,
  phone: generatePhone,
  idCard: generateIdCard,
  gender: generateGender,
  age: generateAge,
  birthday: generateBirthday,
  address: generateAddress,
  company: generateCompany,
  department: () => randomChoice(DEPARTMENTS),
  position: () => randomChoice(POSITIONS),
  salary: generateSalary,
  bankCard: generateBankCard,
  creditCard: generateCreditCard,
  price: generatePrice,
  currency: () => randomChoice(CURRENCIES),
  uuid: generateUuid,
  ip: generateIp,
  mac: generateMac,
  userAgent: () => randomChoice(USER_AGENTS),
  url: generateUrl,
  domain: generateDomain,
  password: generatePassword,
  token: generateToken,
  color: generateColor,
  timestamp: generateTimestamp,
  filename: generateFilename,
  mimeType: () => randomChoice(MIME_TYPES),
};

/** 单个内置字段的取值 */
export function generateField(id: MockFieldId): unknown {
  return FIELD_GENERATORS[id]();
}

/* ---------------------------- 自定义字段规则 ---------------------------- */

export const CUSTOM_TYPES = [
  'string',
  'number',
  'boolean',
  'date',
  'array',
  'enum',
] as const;
export type CustomType = (typeof CUSTOM_TYPES)[number];

export interface CustomField {
  name: string;
  type: CustomType;
  /** 生成规则原文，见 parseRule */
  rule: string;
}

export const CUSTOM_TYPE_LABELS: Record<CustomType, string> = {
  string: 'Mock-Type-String',
  number: 'Mock-Type-Number',
  boolean: 'Mock-Type-Boolean',
  date: 'Mock-Type-Date',
  array: 'Mock-Type-Array',
  enum: 'Mock-Type-Enum',
};

/**
 * 规则语法（每种类型一段，写在 UI 的占位提示里）：
 *
 * - `string`：`长度` 或 `最小-最大`，可加字符集后缀 `@alpha|@digits|@hex|@cjk`
 *   例：`10`、`5-20`、`8@hex`
 * - `number`：`最小-最大`，可加小数位 `:位数`
 *   例：`1-100`、`1-100:2`、`42`
 * - `boolean`：可选 `真值概率(0~1)`
 *   例：`0.3`
 * - `date`：`起..止`（YYYY-MM-DD）
 *   例：`2024-01-01..2024-12-31`
 * - `array`：`元素个数` 或 `最小-最大`
 *   例：`3`、`1-5`
 * - `enum`：用 `|` 分隔的候选值
 *   例：`待支付|已支付|已取消`
 *
 * 规则为空或不合法时回落到该类型的默认行为（与旧版一致）。
 */
export interface ParsedRule {
  /** 数值范围；string 是长度、array 是元素个数、number 是取值范围 */
  min: number;
  max: number;
  decimals?: number;
  charset?: string;
  /** date 的起止时间戳 */
  from?: number;
  to?: number;
  /** enum 的候选值 */
  choices?: string[];
  /** 规则是否被识别（false 表示走了默认值） */
  ok: boolean;
}

const CHARSETS: Record<string, string> = {
  alpha: CHARS_ALPHA,
  digits: CHARS_DIGITS,
  hex: CHARS_HEX,
  cjk: CHARS_CJK,
};

const DATE_ONLY =
  /^\s*(\d{4})-(\d{2})-(\d{2})\s*\.\.\s*(\d{4})-(\d{2})-(\d{2})\s*$/;
const RANGE_WITH_CHARSET = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*(?:@([a-z]+))?\s*$/i;
const RANGE_WITH_DECIMALS =
  /^\s*(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?))?\s*(?::\s*([0-4]))?\s*$/;

const toTimestamp = (y: string, m: string, d: string) =>
  new Date(Number(y), Number(m) - 1, Number(d)).getTime();

/** 解析一段规则文本；识别不了就返回 `ok: false` 加该类型的默认范围 */
export function parseRule(type: CustomType, rule: string): ParsedRule {
  const text = rule.trim();

  if (type === 'enum') {
    const choices = text
      .split('|')
      .map((item) => item.trim())
      .filter(Boolean);
    return { min: 0, max: 0, choices, ok: choices.length > 0 };
  }

  if (type === 'date') {
    const matched = DATE_ONLY.exec(text);
    if (matched) {
      const [, y1, m1, d1, y2, m2, d2] = matched;
      const from = toTimestamp(y1, m1, d1);
      const to = toTimestamp(y2, m2, d2);
      if (Number.isFinite(from) && Number.isFinite(to) && from <= to) {
        return { min: 0, max: 0, from, to, ok: true };
      }
    }
    // 默认：2020-01-01 至今
    return {
      min: 0,
      max: 0,
      from: new Date(2020, 0, 1).getTime(),
      to: Date.now(),
      ok: false,
    };
  }

  if (type === 'number') {
    const matched = RANGE_WITH_DECIMALS.exec(text);
    if (matched) {
      const a = Number(matched[1]);
      const b = matched[2] === undefined ? a : Number(matched[2]);
      const decimals = matched[3] === undefined ? 0 : Number(matched[3]);
      const min = Math.min(a, b);
      const max = Math.max(a, b);
      if (Number.isFinite(min) && Number.isFinite(max)) {
        return { min, max, decimals, ok: true };
      }
    }
    return { min: 1, max: 1000, decimals: 0, ok: false };
  }

  // boolean 要排在通用的「范围」正则前面：它只有一个 0~1 的概率，
  // 否则 `2` 这种会被当成 min=max=2 的区间而永远为真。
  if (type === 'boolean') {
    const probability = Number(text);
    if (
      text &&
      Number.isFinite(probability) &&
      probability >= 0 &&
      probability <= 1
    ) {
      return { min: probability, max: probability, ok: true };
    }
    return { min: 0.5, max: 0.5, ok: false };
  }

  const matched = RANGE_WITH_CHARSET.exec(text);
  if (matched) {
    const a = Number(matched[1]);
    const b = matched[2] === undefined ? a : Number(matched[2]);
    const min = Math.min(a, b);
    const max = Math.max(a, b);
    if (Number.isFinite(min) && Number.isFinite(max)) {
      return {
        min,
        max,
        charset: matched[3] ? CHARSETS[matched[3].toLowerCase()] : undefined,
        ok: true,
      };
    }
  }

  // string / array 的默认范围
  return type === 'string'
    ? { min: 5, max: 20, ok: false }
    : { min: 1, max: 5, ok: false };
}

/** 按规则生成单个自定义字段的值 */
export function generateCustomValue(field: CustomField): unknown {
  const parsed = parseRule(field.type, field.rule);
  const span = randomInt(parsed.min, parsed.max);

  switch (field.type) {
    case 'string':
      return randomString(Math.max(0, span), parsed.charset);
    case 'number':
      return parsed.decimals
        ? randomFloat(parsed.min, parsed.max, parsed.decimals)
        : randomInt(parsed.min, parsed.max);
    case 'boolean':
      return Math.random() < (parsed.ok ? parsed.min : 0.5);
    case 'date': {
      // 没写规则就回落到内置的 2020-01-01 ~ 今天
      if (!parsed.ok || parsed.from === undefined || parsed.to === undefined)
        return generateDate();
      return new Date(parsed.from + Math.random() * (parsed.to - parsed.from))
        .toISOString()
        .slice(0, 10);
    }
    case 'array':
      return Array.from({ length: Math.max(0, span) }, () =>
        randomString(randomInt(5, 12)),
      );
    case 'enum': {
      const choices = parsed.choices ?? [];
      return choices.length ? randomChoice(choices) : randomString(8);
    }
    default:
      return randomString(10);
  }
}

/* ------------------------------ 行与输出 ------------------------------ */

export type MockRow = Record<string, unknown>;

export interface GenerateOptions {
  count: number;
  fields: MockFieldId[];
  customs: CustomField[];
}

/** 生成 `count` 条记录；字段按传入顺序落到对象键上 */
export function generateRows({
  count,
  fields,
  customs,
}: GenerateOptions): MockRow[] {
  const total = Math.min(Math.max(Math.trunc(count) || 0, 0), 1000);
  return Array.from({ length: total }, () => {
    const row: MockRow = {};
    for (const id of fields) row[id] = generateField(id);
    for (const custom of customs)
      row[custom.name] = generateCustomValue(custom);
    return row;
  });
}

export type OutputFormat = 'json' | 'csv' | 'sql' | 'xml';

export const OUTPUT_FORMATS: {
  id: OutputFormat;
  label: string;
  extension: string;
}[] = [
  { id: 'json', label: 'Mock-Format-Json', extension: 'json' },
  { id: 'csv', label: 'Mock-Format-Csv', extension: 'csv' },
  { id: 'sql', label: 'Mock-Format-Sql', extension: 'sql' },
  { id: 'xml', label: 'Mock-Format-Xml', extension: 'xml' },
];

const csvCell = (value: unknown) => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return csvCell(JSON.stringify(value));
  // 到这里只剩原始类型：显式收窄，避免 String() 对未知类型兜底成 [object Object]
  const text = String(value as string | number | boolean | bigint);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const toCsv = (rows: MockRow[]) => {
  if (!rows.length) return '';
  const columns = Object.keys(rows[0]);
  return [
    columns.join(','),
    ...rows.map((row) =>
      columns.map((column) => csvCell(row[column])).join(','),
    ),
  ].join('\n');
};

const SQL_TABLE = 'fake_data';

const toSql = (rows: MockRow[]) => {
  if (!rows.length) return '';
  const columns = Object.keys(rows[0]);
  const schema =
    `-- 表结构\nCREATE TABLE ${SQL_TABLE} (\n` +
    columns.map((column) => `  ${column} VARCHAR(255)`).join(',\n') +
    '\n);\n\n-- 数据插入\n';
  const inserts = rows
    .map((row) => {
      const values = columns
        .map((column) => {
          const value = row[column];
          if (typeof value === 'object' && value !== null)
            return `'${JSON.stringify(value).replace(/'/g, "''")}'`;
          return typeof value === 'string'
            ? `'${value.replace(/'/g, "''")}'`
            : String(value);
        })
        .join(', ');
      return `INSERT INTO ${SQL_TABLE} (${columns.join(', ')}) VALUES (${values});\n`;
    })
    .join('');
  return schema + inserts;
};

const escapeXml = (value: unknown) => {
  const text = typeof value === 'string' ? value : String(value);
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
};

const toXml = (rows: MockRow[]) => {
  if (!rows.length) return '';
  const body = rows
    .map((row, index) => {
      const entries = Object.entries(row)
        .map(([key, value]) => `    <${key}>${escapeXml(value)}</${key}>\n`)
        .join('');
      return `  <item id="${index + 1}">\n${entries}  </item>\n`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<data>\n${body}</data>`;
};

export function formatOutput(rows: MockRow[], format: OutputFormat): string {
  switch (format) {
    case 'csv':
      return toCsv(rows);
    case 'sql':
      return toSql(rows);
    case 'xml':
      return toXml(rows);
    case 'json':
    default:
      return JSON.stringify(rows, null, 2);
  }
}

const SIZE_UNITS = ['B', 'KB', 'MB', 'GB'];

/** UTF-8 字节数 → 人类可读，和旧版一样保留两位 */
export function bytesLabel(text: string): string {
  const size = new TextEncoder().encode(text).length;
  if (!size) return `0 ${SIZE_UNITS[0]}`;
  const power = Math.min(
    Math.floor(Math.log(size) / Math.log(1024)),
    SIZE_UNITS.length - 1,
  );
  return `${(size / 1024 ** power).toFixed(2)} ${SIZE_UNITS[power]}`;
}
