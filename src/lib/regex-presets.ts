/**
 * 常用正则速查表（条目与 FeHelper 正则工具一致）。
 *
 * 每条同时给出 JS / Python / PHP / Java 四种写法：原文直接带定界符，
 * 唯独 Java 只给裸 pattern（Java 的 Pattern.compile 不要 /…/ 包裹）。
 */
export interface RegexPreset {
  /** 稳定 id，兼作 i18n key 与 React key */
  id: string;
  /** 中文标题，来自原始数据，不走 i18n（速查表本身是中文语料） */
  title: string;
  category: RegexCategory;
  description: string;
  patterns: {
    javascript: string;
    python: string;
    php: string;
    java: string;
  };
}

export type RegexCategory =
  | '验证类'
  | '提取类'
  | '替换类'
  | '格式化类'
  | '特殊字符类'
  | '编程相关'
  | '常用字符'
  | '常用表单'
  | '浏览器UA'
  | 'HTML相关';
export const REGEX_CATEGORIES: RegexCategory[] = [
  '验证类',
  '提取类',
  '替换类',
  '格式化类',
  '特殊字符类',
  '编程相关',
  '常用字符',
  '常用表单',
  '浏览器UA',
  'HTML相关',
];
export const REGEX_PRESETS: RegexPreset[] = [
  {
    id: 'email',
    title: '邮箱验证',
    category: '验证类',
    description:
      '验证电子邮箱地址的合法性，支持@前的各种字符组合，@后必须是域名格式',
    patterns: {
      javascript: '/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$/',
      python: 'r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$"',
      php: '/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$/',
      java: '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$',
    },
  },
  {
    id: 'phone',
    title: '手机号验证',
    category: '验证类',
    description: '验证中国大陆手机号码，支持最新号段',
    patterns: {
      javascript: '/^1[3-9]\\d{9}$/',
      python: 'r"^1[3-9]\\d{9}$"',
      php: '/^1[3-9]\\d{9}$/',
      java: '^1[3-9]\\d{9}$',
    },
  },
  {
    id: 'tel',
    title: '固定电话验证',
    category: '验证类',
    description: '验证固定电话号码，支持区号+号码的格式',
    patterns: {
      javascript: '/^(0\\d{2,3}-?)?\\d{7,8}$/',
      python: 'r"^(0\\d{2,3}-?)?\\d{7,8}$"',
      php: '/^(0\\d{2,3}-?)?\\d{7,8}$/',
      java: '^(0\\d{2,3}-?)?\\d{7,8}$',
    },
  },
  {
    id: 'password',
    title: '密码强度验证',
    category: '验证类',
    description: '密码必须包含大小写字母、数字和特殊字符，长度8-16位',
    patterns: {
      javascript:
        '/^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[@$!%*?&])[A-Za-z\\d@$!%*?&]{8,16}$/',
      python:
        'r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[@$!%*?&])[A-Za-z\\d@$!%*?&]{8,16}$"',
      php: '/^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[@$!%*?&])[A-Za-z\\d@$!%*?&]{8,16}$/',
      java: '^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[@$!%*?&])[A-Za-z\\d@$!%*?&]{8,16}$',
    },
  },
  {
    id: 'qq',
    title: 'QQ号验证',
    category: '验证类',
    description: '验证QQ号，必须是5-11位数字，首位不能为0',
    patterns: {
      javascript: '/^[1-9][0-9]{4,10}$/',
      python: 'r"^[1-9][0-9]{4,10}$"',
      php: '/^[1-9][0-9]{4,10}$/',
      java: '^[1-9][0-9]{4,10}$',
    },
  },
  {
    id: 'postal',
    title: '邮政编码验证',
    category: '验证类',
    description: '验证中国邮政编码，6位数字',
    patterns: {
      javascript: '/^\\d{6}$/',
      python: 'r"^\\d{6}$"',
      php: '/^\\d{6}$/',
      java: '^\\d{6}$',
    },
  },
  {
    id: 'account',
    title: '账号验证',
    category: '验证类',
    description: '验证账号，字母开头，允许5-16位，字母数字下划线组合',
    patterns: {
      javascript: '/^[a-zA-Z]\\w{4,15}$/',
      python: 'r"^[a-zA-Z]\\w{4,15}$"',
      php: '/^[a-zA-Z]\\w{4,15}$/',
      java: '^[a-zA-Z]\\w{4,15}$',
    },
  },
  {
    id: 'url',
    title: 'URL验证',
    category: '验证类',
    description:
      '验证URL地址的合法性，支持http、https协议，可选端口、路径、参数、锚点，支持localhost和IP地址',
    patterns: {
      javascript:
        '/^(https?:\\/\\/)?((([\\w-]+\\.)+[\\w-]+|localhost|\\d{1,3}(?:\\.\\d{1,3}){3}))(\\:\\d{1,5})?(\\/[^\\s?#]*)?(\\?[^\\s#]*)?(#[^\\s]*)?$/i',
      python:
        'r"(https?://)?((([w-]+.)+[w-]+|localhost|d{1,3}(?:.d{1,3}){3}))(:d{1,5})?(/[^s?#]*)?(?[^s#]*)?(#[^s]*)?$"',
      php: '/^(https?:\\/\\/)?((([\\w-]+\\.)+[\\w-]+|localhost|\\d{1,3}(?:\\.\\d{1,3}){3}))(\\:\\d{1,5})?(\\/[^\\s?#]*)?(\\?[^\\s#]*)?(#[^\\s]*)?$/i',
      java: '^(https?:\\/\\/)?((([\\w-]+\\.)+[\\w-]+|localhost|\\d{1,3}(?:\\.\\d{1,3}){3}))(\\:\\d{1,5})?(\\/[^\\s?#]*)?(\\?[^\\s#]*)?(#[^\\s]*)?$',
    },
  },
  {
    id: 'idcard',
    title: '身份证验证',
    category: '验证类',
    description: '验证中国大陆居民身份证号码，支持18位',
    patterns: {
      javascript:
        '/^[1-9]\\d{5}(19|20)\\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\\d|3[01])\\d{3}[0-9X]$/',
      python:
        'r"^[1-9]\\d{5}(19|20)\\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\\d|3[01])\\d{3}[0-9X]$"',
      php: '/^[1-9]\\d{5}(19|20)\\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\\d|3[01])\\d{3}[0-9X]$/',
      java: '^[1-9]\\d{5}(19|20)\\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\\d|3[01])\\d{3}[0-9X]$',
    },
  },
  {
    id: 'ipv4',
    title: 'IPv4地址验证',
    category: '验证类',
    description: '验证IPv4地址格式',
    patterns: {
      javascript:
        '/^((25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\\.){3}(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/',
      python:
        'r"^((25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\\.){3}(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$"',
      php: '/^((25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\\.){3}(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/',
      java: '^((25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\\.){3}(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$',
    },
  },
  {
    id: 'date',
    title: '日期验证',
    category: '验证类',
    description: '验证日期格式（YYYY-MM-DD）',
    patterns: {
      javascript: '/^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$/',
      python: 'r"^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$"',
      php: '/^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$/',
      java: '^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$',
    },
  },
  {
    id: 'html-tag',
    title: 'HTML标签提取',
    category: '提取类',
    description: '提取HTML标签及其内容',
    patterns: {
      javascript: '/<([a-z][a-z0-9]*)[^>]*>.*?<\\/\\1>/gi',
      python: 'r"<([a-z][a-z0-9]*)[^>]*>.*?</\\1>"',
      php: '/<([a-z][a-z0-9]*)[^>]*>.*?<\\/\\1>/i',
      java: '<([a-z][a-z0-9]*)[^>]*>.*?</\\1>',
    },
  },
  {
    id: 'img-url',
    title: '图片URL提取',
    category: '提取类',
    description: '提取HTML中的图片URL',
    patterns: {
      javascript: '/<img[^>]+src="([^">]+)"/gi',
      python: 'r"<img[^>]+src=\\"([^\\">]+)\\""',
      php: '/<img[^>]+src="([^">]+)"/i',
      java: '<img[^>]+src="([^">]+)"',
    },
  },
  {
    id: 'chinese',
    title: '中文字符提取',
    category: '提取类',
    description: '提取中文字符',
    patterns: {
      javascript: '/[\\u4e00-\\u9fa5]/g',
      python: 'r"[\\u4e00-\\u9fa5]"',
      php: '/[\\x{4e00}-\\x{9fa5}]/u',
      java: '[\\u4e00-\\u9fa5]',
    },
  },
  {
    id: 'numbers',
    title: '数字提取',
    category: '提取类',
    description: '提取字符串中的数字',
    patterns: {
      javascript: '/\\d+(\\.\\d+)?/g',
      python: 'r"\\d+(\\.\\d+)?"',
      php: '/\\d+(\\.\\d+)?/',
      java: '\\d+(\\.\\d+)?',
    },
  },
  {
    id: 'email-extract',
    title: '邮箱地址提取',
    category: '提取类',
    description: '提取文本中的邮箱地址',
    patterns: {
      javascript: '/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/g',
      python: 'r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}"',
      php: '/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/',
      java: '[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}',
    },
  },
  {
    id: 'color-hex',
    title: '颜色值提取',
    category: '提取类',
    description: '提取16进制颜色值，支持3位和6位格式',
    patterns: {
      javascript: '/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})/g',
      python: 'r"#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})"',
      php: '/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})/i',
      java: '#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})',
    },
  },
  {
    id: 'ip-extract',
    title: 'IP地址提取',
    category: '提取类',
    description: '提取IPv4地址',
    patterns: {
      javascript: '/\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b/g',
      python: 'r"\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b"',
      php: '/\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b/',
      java: '\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b',
    },
  },
  {
    id: 'trim',
    title: '去除首尾空格',
    category: '替换类',
    description: '去除字符串首尾的空白字符',
    patterns: {
      javascript: '/^\\s+|\\s+$/g',
      python: 'r"^\\s+|\\s+$"',
      php: '/^\\s+|\\s+$/',
      java: '^\\s+|\\s+$',
    },
  },
  {
    id: 'remove-html',
    title: '去除HTML标签',
    category: '替换类',
    description: '去除文本中的HTML标签',
    patterns: {
      javascript: '/<[^>]*>/g',
      python: 'r"<[^>]*>"',
      php: '/<[^>]*>/',
      java: '<[^>]*>',
    },
  },
  {
    id: 'camelcase',
    title: '驼峰命名转换',
    category: '替换类',
    description: '将下划线命名转换为驼峰命名',
    patterns: {
      javascript: '/_([a-z])/g',
      python: 'r"_([a-z])"',
      php: '/_([a-z])/',
      java: '_([a-z])',
    },
  },
  {
    id: 'remove-script',
    title: '去除Script标签',
    category: '替换类',
    description: '去除HTML中的script标签及其内容',
    patterns: {
      javascript: '/<script[^>]*>[\\s\\S]*?<\\/script>/gi',
      python: 'r"<script[^>]*>[\\s\\S]*?</script>"',
      php: '/<script[^>]*>[\\s\\S]*?<\\/script>/i',
      java: '<script[^>]*>[sS]*?</script>',
    },
  },
  {
    id: 'remove-space',
    title: '去除多余空格',
    category: '替换类',
    description: '将多个连续空格替换为单个空格',
    patterns: {
      javascript: '/\\s+/g',
      python: 'r"\\s+"',
      php: '/\\s+/',
      java: '\\s+',
    },
  },
  {
    id: 'remove-comment',
    title: '去除注释',
    category: '替换类',
    description: '去除JavaScript单行和多行注释',
    patterns: {
      javascript: '/\\/\\*[\\s\\S]*?\\*\\/|\\/\\/.*$/gm',
      python: 'r"#.*$"',
      php: '/\\/\\*[\\s\\S]*?\\*\\/|\\/\\/.*$/m',
      java: '\\/\\*[\\s\\S]*?\\*\\/|\\/\\/.*$',
    },
  },
  {
    id: 'number',
    title: '数字验证',
    category: '验证类',
    description: '验证是否为数字',
    patterns: {
      javascript: '/^\\d+$/',
      python: 'r"^\\d+$"',
      php: '/^\\d+$/',
      java: '^\\d+$',
    },
  },
  {
    id: 'number-n-digits',
    title: 'n位数字验证',
    category: '验证类',
    description: '验证是否为n位数字',
    patterns: {
      javascript: '/^\\d{n}$/',
      python: 'r"^\\d{n}$"',
      php: '/^\\d{n}$/',
      java: '^\\d{n}$',
    },
  },
  {
    id: 'number-min-n-digits',
    title: '至少n位数字验证',
    category: '验证类',
    description: '验证是否为至少n位数字',
    patterns: {
      javascript: '/^\\d{n,}$/',
      python: 'r"^\\d{n,}$"',
      php: '/^\\d{n,}$/',
      java: '^\\d{n,}$',
    },
  },
  {
    id: 'number-range-digits',
    title: '数字位数范围验证',
    category: '验证类',
    description: '验证数字位数范围',
    patterns: {
      javascript: '/^\\d{m,n}$/',
      python: 'r"^\\d{m,n}$"',
      php: '/^\\d{m,n}$/',
      java: '^\\d{m,n}$',
    },
  },
  {
    id: 'decimal',
    title: '小数验证',
    category: '验证类',
    description: '验证小数',
    patterns: {
      javascript: '/^\\d+\\.\\d+$/',
      python: 'r"^\\d+\\.\\d+$"',
      php: '/^\\d+\\.\\d+$/',
      java: '^\\d+\\.\\d+$',
    },
  },
  {
    id: 'integer',
    title: '整数验证',
    category: '验证类',
    description: '验证整数',
    patterns: {
      javascript: '/^-?\\d+$/',
      python: 'r"^-?\\d+$"',
      php: '/^-?\\d+$/',
      java: '^-?\\d+$',
    },
  },
  {
    id: 'chinese-name',
    title: '中文姓名验证',
    category: '验证类',
    description: '验证中文姓名',
    patterns: {
      javascript: '/^[\\u4e00-\\u9fa5]{2,}$/',
      python: 'r"^[\\u4e00-\\u9fa5]{2,}$"',
      php: '/^[\\x{4e00}-\\x{9fa5}]{2,}$/u',
      java: '^[\\u4e00-\\u9fa5]{2,}$',
    },
  },
  {
    id: 'english-name',
    title: '英文姓名验证',
    category: '验证类',
    description: '验证英文姓名',
    patterns: {
      javascript: '/^[A-Za-z\\s]+$/',
      python: 'r"^[A-Za-z\\s]+$"',
      php: '/^[A-Za-z\\s]+$/',
      java: '^[A-Za-z\\s]+$',
    },
  },
  {
    id: 'username',
    title: '用户名验证',
    category: '验证类',
    description: '验证用户名',
    patterns: {
      javascript: '/^[a-zA-Z0-9_]{4,16}$/',
      python: 'r"^[a-zA-Z0-9_]{4,16}$"',
      php: '/^[a-zA-Z0-9_]{4,16}$/',
      java: '^[a-zA-Z0-9_]{4,16}$',
    },
  },
  {
    id: 'password-strong',
    title: '强密码验证',
    category: '验证类',
    description: '强密码（8-16位，含大小写字母、数字、特殊字符）',
    patterns: {
      javascript:
        '/^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[@$!%*?&])[A-Za-z\\d@$!%*?&]{8,16}$/',
      python:
        'r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[@$!%*?&])[A-Za-z\\d@$!%*?&]{8,16}$"',
      php: '/^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[@$!%*?&])[A-Za-z\\d@$!%*?&]{8,16}$/',
      java: '^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[@$!%*?&])[A-Za-z\\d@$!%*?&]{8,16}$',
    },
  },
  {
    id: 'mac-address',
    title: 'MAC地址验证',
    category: '验证类',
    description: '验证MAC地址',
    patterns: {
      javascript: '/^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/',
      python: 'r"^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$"',
      php: '/^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/',
      java: '^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$',
    },
  },
  {
    id: 'hex-color',
    title: '16进制颜色验证',
    category: '验证类',
    description: '验证16进制颜色',
    patterns: {
      javascript: '/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/',
      python: 'r"^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$"',
      php: '/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/',
      java: '^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$',
    },
  },
  {
    id: 'version-number',
    title: '版本号验证',
    category: '验证类',
    description: '验证版本号格式',
    patterns: {
      javascript: '/^\\d+\\.\\d+\\.\\d+$/',
      python: 'r"^\\d+\\.\\d+\\.\\d+$"',
      php: '/^\\d+\\.\\d+\\.\\d+$/',
      java: '^\\d+\\.\\d+\\.\\d+$',
    },
  },
  {
    id: 'link-extract',
    title: '链接提取',
    category: '提取类',
    description: '提取文本中的链接',
    patterns: {
      javascript: '/https?:\\/\\/[^\\s]+/g',
      python: 'r"https?:\\/\\/[^\\s]+"',
      php: '/https?:\\/\\/[^\\s]+/g',
      java: 'https?:\\/\\/[^\\s]+',
    },
  },
  {
    id: 'money',
    title: '金额格式化',
    category: '格式化类',
    description: '匹配金额（保留两位小数）',
    patterns: {
      javascript: '/^\\d+(?:\\.\\d{1,2})?$/',
      python: 'r"^\\d+(?:\\.\\d{1,2})?$"',
      php: '/^\\d+(?:\\.\\d{1,2})?$/',
      java: '^\\d+(?:\\.\\d{1,2})?$',
    },
  },
  {
    id: 'phone-format',
    title: '手机号格式化',
    category: '格式化类',
    description: '匹配中国大陆手机号格式',
    patterns: {
      javascript: '/^1[3-9]\\d{9}$/',
      python: 'r"^1[3-9]\\d{9}$"',
      php: '/^1[3-9]\\d{9}$/',
      java: '^1[3-9]\\d{9}$',
    },
  },
  {
    id: 'date-format',
    title: '日期格式化',
    category: '格式化类',
    description: '匹配日期格式（YYYY-MM-DD）',
    patterns: {
      javascript: '/^\\d{4}-\\d{2}-\\d{2}$/',
      python: 'r"^\\d{4}-\\d{2}-\\d{2}$"',
      php: '/^\\d{4}-\\d{2}-\\d{2}$/',
      java: '^\\d{4}-\\d{2}-\\d{2}$',
    },
  },
  {
    id: 'card-format',
    title: '银行卡格式化',
    category: '格式化类',
    description: '匹配银行卡号（16或19位数字）',
    patterns: {
      javascript: '/^\\d{16}|\\d{19}$/',
      python: 'r"^\\d{16}|\\d{19}$"',
      php: '/^\\d{16}|\\d{19}$/',
      java: '^\\d{16}|\\d{19}$',
    },
  },
  {
    id: 'idcard-format',
    title: '身份证格式化',
    category: '格式化类',
    description: '匹配中国大陆18位身份证号',
    patterns: {
      javascript:
        '/^[1-9]\\d{5}(19|20)\\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\\d|3[01])\\d{3}[0-9Xx]$/',
      python:
        'r"^[1-9]\\d{5}(19|20)\\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\\d|3[01])\\d{3}[0-9Xx]$"',
      php: '/^[1-9]\\d{5}(19|20)\\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\\d|3[01])\\d{3}[0-9Xx]$/',
      java: '^[1-9]\\d{5}(19|20)\\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\\d|3[01])\\d{3}[0-9Xx]$',
    },
  },
  {
    id: 'emoji',
    title: 'Emoji表情',
    category: '特殊字符类',
    description: '匹配Emoji表情字符',
    patterns: {
      javascript: '/[\\uD83C-\\uDBFF\\uDC00-\\uDFFF]+/g',
      python: 'r"[\\U0001F600-\\U0001F64F]"',
      php: '/[\\x{1F600}-\\x{1F64F}]/u',
      java: '[\\uD83C-\\uDBFF\\uDC00-\\uDFFF]',
    },
  },
  {
    id: 'special-char',
    title: '特殊字符',
    category: '特殊字符类',
    description: '匹配特殊字符',
    patterns: {
      javascript: '/[!@#$%^&*(),.?":{}|<>]/g',
      python: 'r"[!@#$%^&*(),.?":{}|<>]"',
      php: '/[!@#$%^&*(),.?":{}|<>]/',
      java: '[!@#$%^&*(),.?":{}|<>]',
    },
  },
  {
    id: 'unicode',
    title: 'Unicode字符',
    category: '特殊字符类',
    description: '匹配Unicode字符',
    patterns: {
      javascript: '/\\u[0-9a-fA-F]{4}/g',
      python: 'r"\\u[0-9a-fA-F]{4}"',
      php: '/\\u[0-9a-fA-F]{4}/',
      java: '\\u[0-9a-fA-F]{4}',
    },
  },
  {
    id: 'invisible-char',
    title: '不可见字符',
    category: '特殊字符类',
    description: '匹配不可见字符（如空格、制表符等）',
    patterns: {
      javascript: '/[\\s\\u200B-\\u200D\\uFEFF]/g',
      python: 'r"[\\s\\u200B-\\u200D\\uFEFF]"',
      php: '/[\\s\\x{200B}-\\x{200D}\\x{FEFF}]/u',
      java: '[\\s\\u200B-\\u200D\\uFEFF]',
    },
  },
  {
    id: 'variable',
    title: '变量命名',
    category: '编程相关',
    description: '匹配常见变量命名（字母、下划线、数字，不能以数字开头）',
    patterns: {
      javascript: '/^[a-zA-Z_][a-zA-Z0-9_]*$/',
      python: 'r"^[a-zA-Z_][a-zA-Z0-9_]*$"',
      php: '/^[a-zA-Z_][a-zA-Z0-9_]*$/',
      java: '^[a-zA-Z_][a-zA-Z0-9_]*$',
    },
  },
  {
    id: 'function',
    title: '函数声明',
    category: '编程相关',
    description: '匹配JavaScript函数声明',
    patterns: {
      javascript: '/function\\s+[a-zA-Z_][a-zA-Z0-9_]*\\s*\\(/',
      python: 'r"def\\s+[a-zA-Z_][a-zA-Z0-9_]*\\s*\\("',
      php: '/function\\s+[a-zA-Z_][a-zA-Z0-9_]*\\s*\\(/',
      java: 'function\\s+[a-zA-Z_][a-zA-Z0-9_]*\\s*\\(',
    },
  },
  {
    id: 'json',
    title: 'JSON格式',
    category: '编程相关',
    description: '匹配简单JSON格式',
    patterns: {
      javascript: '/^\\{.*\\}$/s',
      python: 'r"^\\{.*\\}$"',
      php: '/^\\{.*\\}$/s',
      java: '^\\{.*\\}$',
    },
  },
  {
    id: 'xml',
    title: 'XML标签',
    category: '编程相关',
    description: '匹配XML标签',
    patterns: {
      javascript: '/<([a-zA-Z][a-zA-Z0-9]*)\\b[^>]*>(.*?)<\\/\\1>/',
      python: 'r"<([a-zA-Z][a-zA-Z0-9]*)\\b[^>]*>(.*?)<\\/\\1>"',
      php: '/<([a-zA-Z][a-zA-Z0-9]*)\\b[^>]*>(.*?)<\\/\\1>/',
      java: '<([a-zA-Z][a-zA-Z0-9]*)\\b[^>]*>(.*?)<\\/\\1>',
    },
  },
  {
    id: 'css',
    title: 'CSS选择器',
    category: '编程相关',
    description: '匹配简单CSS选择器',
    patterns: {
      javascript: '/^[a-zA-Z][a-zA-Z0-9-_]*$/',
      python: 'r"^[a-zA-Z][a-zA-Z0-9-_]*$"',
      php: '/^[a-zA-Z][a-zA-Z0-9-_]*$/',
      java: '^[a-zA-Z][a-zA-Z0-9-_]*$',
    },
  },
  {
    id: 'chinese-char',
    title: '匹配中文字符',
    category: '常用字符',
    description: '匹配所有中文字符',
    patterns: {
      javascript: '/[一-龥]/gm',
      python: 'r"[一-龥]"',
      php: '/[\\x{4e00}-\\x{9fa5}]/u',
      java: '[一-龥]',
    },
  },
  {
    id: 'double-byte-char',
    title: '匹配双字节字符',
    category: '常用字符',
    description: '匹配所有双字节字符',
    patterns: {
      javascript: '/[^\u0000-ÿ]/igm',
      python: 'r"[^\u0000-ÿ]"',
      php: '/[^\u0000-ÿ]/i',
      java: '[^\u0000-ÿ]',
    },
  },
  {
    id: 'trim-line',
    title: '匹配行尾行首空白',
    category: '常用字符',
    description: '匹配每行首尾的空白字符',
    patterns: {
      javascript: '/(^\\s*)|(\\s*$)/',
      python: 'r"(^\\s*)|(\\s*$)"',
      php: '/(^\\s*)|(\\s*$)/',
      java: '(^\\s*)|(\\s*$)',
    },
  },
  {
    id: 'only-number',
    title: '只能输入数字',
    category: '常用字符',
    description: '只能输入数字',
    patterns: {
      javascript: '/^\\d+$/',
      python: 'r"^\\d+$"',
      php: '/^\\d+$/',
      java: '^\\d+$',
    },
  },
  {
    id: 'number-n',
    title: '只能输入n个数字',
    category: '常用字符',
    description: '只能输入n个数字',
    patterns: {
      javascript: '/^\\d{n}$/',
      python: 'r"^\\d{n}$"',
      php: '/^\\d{n}$/',
      java: '^\\d{n}$',
    },
  },
  {
    id: 'number-min-n',
    title: '至少输入n个以上的数字',
    category: '常用字符',
    description: '至少输入n个以上的数字',
    patterns: {
      javascript: '/^\\d{n,}$/',
      python: 'r"^\\d{n,}$"',
      php: '/^\\d{n,}$/',
      java: '^\\d{n,}$',
    },
  },
  {
    id: 'number-m-n',
    title: '只能输入m到n个数字',
    category: '常用字符',
    description: '只能输入m到n个数字',
    patterns: {
      javascript: '/^\\d{m,n}$/',
      python: 'r"^\\d{m,n}$"',
      php: '/^\\d{m,n}$/',
      java: '^\\d{m,n}$',
    },
  },
  {
    id: 'only-alpha',
    title: '只能由英文字母组成',
    category: '常用字符',
    description: '只能由英文字母组成',
    patterns: {
      javascript: '/^[a-z]+$/i',
      python: 'r"^[a-zA-Z]+$"',
      php: '/^[a-zA-Z]+$/',
      java: '^[a-zA-Z]+$',
    },
  },
  {
    id: 'only-uppercase',
    title: '只能由大写英文字母组成',
    category: '常用字符',
    description: '只能由大写英文字母组成',
    patterns: {
      javascript: '/^[A-Z]+$/',
      python: 'r"^[A-Z]+$"',
      php: '/^[A-Z]+$/',
      java: '^[A-Z]+$',
    },
  },
  {
    id: 'alpha-number',
    title: '只能由英文和数字组成',
    category: '常用字符',
    description: '只能由英文和数字组成',
    patterns: {
      javascript: '/^[a-z0-9]+$/i',
      python: 'r"^[a-zA-Z0-9]+$"',
      php: '/^[a-zA-Z0-9]+$/',
      java: '^[a-zA-Z0-9]+$',
    },
  },
  {
    id: 'alpha-number-underscore',
    title: '只能由英文、数字、下划线组成',
    category: '常用字符',
    description: '只能由英文、数字、下划线组成',
    patterns: {
      javascript: '/^\\w+$/',
      python: 'r"^\\w+$"',
      php: '/^\\w+$/',
      java: '^\\w+$',
    },
  },
  {
    id: 'email-simple',
    title: '匹配Email地址',
    category: '常用表单',
    description: '匹配Email地址',
    patterns: {
      javascript: '/w+([-+.w+])*@w+([-.]w+)*.w+([-.]w+)*/',
      python: 'r"w+[-+.w+]*@w+[-.w+]*.w+[-.w+]*"',
      php: '/w+([-+.w+])*@w+([-.]w+)*.w+([-.]w+)*/',
      java: 'w+([-+.w+])*@w+([-.]w+)*.w+([-.]w+)*',
    },
  },
  {
    id: 'url-simple',
    title: '匹配URL地址',
    category: '常用表单',
    description: '匹配URL地址',
    patterns: {
      javascript:
        '/^https?://(([a-zA-Z0-9_-])+(.)?)*(?::d+)?(/((.)?(?)?=?&?[a-zA-Z0-9_-](?)?)*)*$/i',
      python:
        'r"^https?://(([a-zA-Z0-9_-])+(.)?)*(?::d+)?(/((.)?(?)?=?&?[a-zA-Z0-9_-](?)?)*)*$"',
      php: '/^https?://(([a-zA-Z0-9_-])+(.)?)*(?::d+)?(/((.)?(?)?=?&?[a-zA-Z0-9_-](?)?)*)*$/i',
      java: '^https?://(([a-zA-Z0-9_-])+(.)?)*(?::d+)?(/((.)?(?)?=?&?[a-zA-Z0-9_-](?)?)*)*$',
    },
  },
  {
    id: 'mobile-cn',
    title: '匹配手机号码',
    category: '常用表单',
    description: '匹配中国大陆手机号码',
    patterns: {
      javascript:
        '/^(0|86|17951)?(13[0-9]|15[012356789]|166|17[3678]|18[0-9]|14[57])[0-9]{8}$/',
      python:
        'r"^(0|86|17951)?(13[0-9]|15[012356789]|166|17[3678]|18[0-9]|14[57])[0-9]{8}$"',
      php: '/^(0|86|17951)?(13[0-9]|15[012356789]|166|17[3678]|18[0-9]|14[57])[0-9]{8}$/',
      java: '^(0|86|17951)?(13[0-9]|15[012356789]|166|17[3678]|18[0-9]|14[57])[0-9]{8}$',
    },
  },
  {
    id: 'idcard-mix',
    title: '匹配身份证号',
    category: '常用表单',
    description: '匹配中国大陆身份证号',
    patterns: {
      javascript:
        '/^(^[1-9]d{7}((0d)|(1[0-2]))(([0|1|2]d)|3[0-1])d{3}$)|(^[1-9]d{5}[1-9]d{3}((0d)|(1[0-2]))(([0|1|2]d)|3[0-1])((d{4})|d{3}[Xx])$)$/',
      python:
        'r"(^[1-9]d{7}((0d)|(1[0-2]))(([0|1|2]d)|3[0-1])d{3}$)|(^[1-9]d{5}[1-9]d{3}((0d)|(1[0-2]))(([0|1|2]d)|3[0-1])((d{4})|d{3}[Xx])$)"',
      php: '/^(^[1-9]d{7}((0d)|(1[0-2]))(([0|1|2]d)|3[0-1])d{3}$)|(^[1-9]d{5}[1-9]d{3}((0d)|(1[0-2]))(([0|1|2]d)|3[0-1])((d{4})|d{3}[Xx])$)$/',
      java: '(^[1-9]d{7}((0d)|(1[0-2]))(([0|1|2]d)|3[0-1])d{3}$)|(^[1-9]d{5}[1-9]d{3}((0d)|(1[0-2]))(([0|1|2]d)|3[0-1])((d{4})|d{3}[Xx])$)',
    },
  },
  {
    id: 'postal-code',
    title: '匹配邮编号',
    category: '常用表单',
    description: '匹配中国邮政编码',
    patterns: {
      javascript: '/^[1-9]d{5}(?!d)$/',
      python: 'r"^[1-9]d{5}(?!d)$"',
      php: '/^[1-9]d{5}(?!d)$/',
      java: '^[1-9]d{5}(?!d)$',
    },
  },
  {
    id: 'date-ymd',
    title: '匹配日期(yyyy-MM-dd)',
    category: '常用表单',
    description: '匹配日期格式(yyyy-MM-dd)',
    patterns: {
      javascript: '/^[1-2][0-9][0-9][0-9]-[0-1]{0,1}[0-9]-[0-3]{0,1}[0-9]$/',
      python: 'r"^[1-2][0-9][0-9][0-9]-[0-1]{0,1}[0-9]-[0-3]{0,1}[0-9]$"',
      php: '/^[1-2][0-9][0-9][0-9]-[0-1]{0,1}[0-9]-[0-3]{0,1}[0-9]$/',
      java: '^[1-2][0-9][0-9][0-9]-[0-1]{0,1}[0-9]-[0-3]{0,1}[0-9]$',
    },
  },
  {
    id: 'car-plate-blue',
    title: '匹配车牌号(蓝牌)',
    category: '常用表单',
    description: '匹配中国大陆蓝牌车牌号',
    patterns: {
      javascript:
        '/^[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼使领A-Z][A-Z][A-Z0-9]{4}[A-Z0-9挂学警港澳]$/',
      python:
        'r"^[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼使领A-Z][A-Z][A-Z0-9]{4}[A-Z0-9挂学警港澳]$"',
      php: '/^[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼使领A-Z][A-Z][A-Z0-9]{4}[A-Z0-9挂学警港澳]$/',
      java: '^[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼使领A-Z][A-Z][A-Z0-9]{4}[A-Z0-9挂学警港澳]$',
    },
  },
  {
    id: 'car-plate-green',
    title: '匹配车牌号(绿牌)',
    category: '常用表单',
    description: '匹配中国大陆绿牌车牌号',
    patterns: {
      javascript:
        '/^[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼使领A-Z][A-Z][A-Z0-9]{5}[A-Z0-9挂学警港澳]$/',
      python:
        'r"^[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼使领A-Z][A-Z][A-Z0-9]{5}[A-Z0-9挂学警港澳]$"',
      php: '/^[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼使领A-Z][A-Z][A-Z0-9]{5}[A-Z0-9挂学警港澳]$/',
      java: '^[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼使领A-Z][A-Z][A-Z0-9]{5}[A-Z0-9挂学警港澳]$',
    },
  },
  {
    id: 'ua-ie',
    title: '从UA判断是否为IE浏览器',
    category: '浏览器UA',
    description: '匹配IE浏览器的userAgent',
    patterns: {
      javascript: '/msie (\\d+\\.\\d+)/i',
      python: 'r"msie (\\d+\\.\\d+)"',
      php: '/msie (\\d+\\.\\d+)/i',
      java: 'msie (\\d+\\.\\d+)',
    },
  },
  {
    id: 'ua-webkit',
    title: '从UA判断是否为webkit内核',
    category: '浏览器UA',
    description: '匹配webkit内核的userAgent',
    patterns: {
      javascript: '/webkit/i',
      python: 'r"webkit"',
      php: '/webkit/i',
      java: 'webkit',
    },
  },
  {
    id: 'ua-chrome',
    title: '从UA判断是否为chrome浏览器',
    category: '浏览器UA',
    description: '匹配chrome浏览器的userAgent',
    patterns: {
      javascript: '/chrome\\/(\\d+\\.\\d+)/i',
      python: 'r"chrome/(\\d+\\.\\d+)"',
      php: '/chrome\\/(\\d+\\.\\d+)/i',
      java: 'chrome/(\\d+\\.\\d+)',
    },
  },
  {
    id: 'ua-firefox',
    title: '从UA判断是否为firefox浏览器',
    category: '浏览器UA',
    description: '匹配firefox浏览器的userAgent',
    patterns: {
      javascript: '/firefox\\/(\\d+\\.\\d+)/i',
      python: 'r"firefox/(\\d+\\.\\d+)"',
      php: '/firefox\\/(\\d+\\.\\d+)/i',
      java: 'firefox/(\\d+\\.\\d+)',
    },
  },
  {
    id: 'ua-opera',
    title: '从UA判断是否为opera浏览器',
    category: '浏览器UA',
    description: '匹配opera浏览器的userAgent',
    patterns: {
      javascript:
        '/opera(\\/| )(\\d+(\\.\\d+)?)(.+?(version\\/(\\d+(\\.\\d+)?)))?/i',
      python: 'r"opera(/| )(\\d+(\\.\\d+)?)(.+?(version/(\\d+(\\.\\d+)?)))?"',
      php: '/opera(\\/| )(\\d+(\\.\\d+)?)(.+?(version\\/(\\d+(\\.\\d+)?)))?/i',
      java: 'opera(/| )(\\d+(\\.\\d+)?)(.+?(version/(\\d+(\\.\\d+)?)))?',
    },
  },
  {
    id: 'ua-safari',
    title: '从UA判断是否为Safari浏览器',
    category: '浏览器UA',
    description: '匹配Safari浏览器的userAgent',
    patterns: {
      javascript: '/(\\d+\\.\\d)?(?:\\.\\d)?\\s+safari\\/?(\\d+\\.\\d+)?/i',
      python: 'r"(\\d+\\.\\d)?(?:\\.\\d)?\\s+safari/?(\\d+\\.\\d+)?"',
      php: '/(\\d+\\.\\d)?(?:\\.\\d)?\\s+safari\\/?(\\d+\\.\\d+)?/i',
      java: '(\\d+\\.\\d)?(?:\\.\\d)?\\s+safari/?(\\d+\\.\\d+)?',
    },
  },
  {
    id: 'ua-android',
    title: '从UA中判断是否为Android系统',
    category: '浏览器UA',
    description: '匹配Android系统的userAgent',
    patterns: {
      javascript: '/android/i',
      python: 'r"android"',
      php: '/android/i',
      java: 'android',
    },
  },
  {
    id: 'ua-ipad',
    title: '从UA中判断是否为iPad',
    category: '浏览器UA',
    description: '匹配iPad的userAgent',
    patterns: {
      javascript: '/ipad/i',
      python: 'r"ipad"',
      php: '/ipad/i',
      java: 'ipad',
    },
  },
  {
    id: 'ua-iphone',
    title: '从UA中判断是否为iPhone',
    category: '浏览器UA',
    description: '匹配iPhone的userAgent',
    patterns: {
      javascript: '/iphone/i',
      python: 'r"iphone"',
      php: '/iphone/i',
      java: 'iphone',
    },
  },
  {
    id: 'ua-mac',
    title: '从UA判断是否为Mac OS平台',
    category: '浏览器UA',
    description: '匹配Mac OS的userAgent',
    patterns: {
      javascript: '/macintosh/i',
      python: 'r"macintosh"',
      php: '/macintosh/i',
      java: 'macintosh',
    },
  },
  {
    id: 'ua-windows',
    title: '从UA中判断是否为Windows平台',
    category: '浏览器UA',
    description: '匹配Windows平台的userAgent',
    patterns: {
      javascript: '/windows/i',
      python: 'r"windows"',
      php: '/windows/i',
      java: 'windows',
    },
  },
  {
    id: 'ua-mobile',
    title: '从UA中判断是否为移动终端',
    category: '浏览器UA',
    description: '匹配移动终端的userAgent',
    patterns: {
      javascript:
        '/(nokia|iphone|android|ipad|motorola|^mot-|softbank|foma|docomo|kddi|up\\.browser|up\\.link|htc|dopod|blazer|netfront|helio|hosin|huawei|novarra|CoolPad|webos|techfaith|palmsource|blackberry|alcatel|amoi|ktouch|nexian|samsung|^sam-|s[cg]h|^lge|ericsson|philips|sagem|wellcom|bunjalloo|maui|symbian|smartphone|midp|wap|phone|windows ce|iemobile|^spice|^bird|^zte-|longcos|pantech|gionee|^sie-|portalmmm|jig\\s browser|hiptop|^ucweb|^benq|haier|^lct|opera\\s*mobi|opera*mini|320x320|240x320|176x220)/i',
      python:
        'r"(nokia|iphone|android|ipad|motorola|^mot-|softbank|foma|docomo|kddi|up\\.browser|up\\.link|htc|dopod|blazer|netfront|helio|hosin|huawei|novarra|CoolPad|webos|techfaith|palmsource|blackberry|alcatel|amoi|ktouch|nexian|samsung|^sam-|s[cg]h|^lge|ericsson|philips|sagem|wellcom|bunjalloo|maui|symbian|smartphone|midp|wap|phone|windows ce|iemobile|^spice|^bird|^zte-|longcos|pantech|gionee|^sie-|portalmmm|jig\\s browser|hiptop|^ucweb|^benq|haier|^lct|opera\\s*mobi|opera*mini|320x320|240x320|176x220)"',
      php: '/(nokia|iphone|android|ipad|motorola|^mot-|softbank|foma|docomo|kddi|up\\.browser|up\\.link|htc|dopod|blazer|netfront|helio|hosin|huawei|novarra|CoolPad|webos|techfaith|palmsource|blackberry|alcatel|amoi|ktouch|nexian|samsung|^sam-|s[cg]h|^lge|ericsson|philips|sagem|wellcom|bunjalloo|maui|symbian|smartphone|midp|wap|phone|windows ce|iemobile|^spice|^bird|^zte-|longcos|pantech|gionee|^sie-|portalmmm|jig\\s browser|hiptop|^ucweb|^benq|haier|^lct|opera\\s*mobi|opera*mini|320x320|240x320|176x220)/i',
      java: '(nokia|iphone|android|ipad|motorola|^mot-|softbank|foma|docomo|kddi|up\\.browser|up\\.link|htc|dopod|blazer|netfront|helio|hosin|huawei|novarra|CoolPad|webos|techfaith|palmsource|blackberry|alcatel|amoi|ktouch|nexian|samsung|^sam-|s[cg]h|^lge|ericsson|philips|sagem|wellcom|bunjalloo|maui|symbian|smartphone|midp|wap|phone|windows ce|iemobile|^spice|^bird|^zte-|longcos|pantech|gionee|^sie-|portalmmm|jig\\s browser|hiptop|^ucweb|^benq|haier|^lct|opera\\s*mobi|opera*mini|320x320|240x320|176x220)',
    },
  },
  {
    id: 'html-link',
    title: '匹配link标签',
    category: 'HTML相关',
    description: '匹配HTML中的link标签',
    patterns: {
      javascript: '/<link\\s(.*?)\\s*(([^&]>)|(\\/>)|(\\<\\/link>))/gi',
      python: 'r"<link\\s(.*?)\\s*(([^&]>)|(\\/>)|(\\<\\/link>))"',
      php: '/<link\\s(.*?)\\s*(([^&]>)|(\\/>)|(\\<\\/link>))/i',
      java: '<link\\s(.*?)\\s*(([^&]>)|(\\/>)|(\\<\\/link>))',
    },
  },
  {
    id: 'not-html-tag',
    title: '匹配非HTML标签',
    category: 'HTML相关',
    description: '匹配非HTML标签',
    patterns: {
      javascript: "/^[^<>`~!/@#}$%:;)(_^{&*=|'+]+$/",
      python: 'r"^[^<>`~!/@#}$%:;)(_^{&*=|\'+]+$"',
      php: "/^[^<>`~!/@#}$%:;)(_^{&*=|'+]+$/",
      java: "^[^<>`~!/@#}$%:;)(_^{&*=|'+]+$",
    },
  },
  {
    id: 'html-script',
    title: '匹配script标签',
    category: 'HTML相关',
    description: '匹配script标签',
    patterns: {
      javascript: '/<script[^>]*>[sS]*?<\\/[^>]*script>/gi',
      python: 'r"<script[^>]*>[sS]*?</[^>]*script>"',
      php: '/<script[^>]*>[sS]*?<\\/[^>]*script>/i',
      java: '<script[^>]*>[sS]*?</[^>]*script>',
    },
  },
  {
    id: 'html-comment',
    title: '匹配HTML注释',
    category: 'HTML相关',
    description: '匹配HTML注释',
    patterns: {
      javascript: '/<!--[sS]*?--\\>/g',
      python: 'r"<!--[sS]*?-->"',
      php: '/<!--[sS]*?--\\>/',
      java: '<!--[sS]*?-->',
    },
  },
  {
    id: 'html-cond-comment',
    title: '匹配HTML条件注释',
    category: 'HTML相关',
    description: '匹配HTML条件注释',
    patterns: {
      javascript: '/[s*ifs+[^]][sw]*]/i',
      python: 'r"[s*ifs+[^]][sw]*]"',
      php: '/[s*ifs+[^]][sw]*]/i',
      java: '[s*ifs+[^]][sw]*]',
    },
  },
  {
    id: 'html-cond-comment-not-ie',
    title: '匹配非IE的条件注释',
    category: 'HTML相关',
    description: '匹配非IE的条件注释',
    patterns: {
      javascript: '/^[ifs+(!IE|false)]>.*<![endif]$/i',
      python: 'r"^[ifs+(!IE|false)]>.*<![endif]$"',
      php: '/^[ifs+(!IE|false)]>.*<![endif]$/i',
      java: '^[ifs+(!IE|false)]>.*<![endif]$',
    },
  },
  {
    id: 'css-expression',
    title: '匹配CSS expression',
    category: 'HTML相关',
    description: '匹配CSS expression',
    patterns: {
      javascript: '/expression[s\r\n ]?(/gi',
      python: 'r"expression[s\r\n ]?("',
      php: '/expression[s\r\n ]?(/i',
      java: 'expression[s\r\n ]?(',
    },
  },
  {
    id: 'illegal-html-tag',
    title: '匹配不合法的HTML标签',
    category: 'HTML相关',
    description: '匹配不合法的HTML标签',
    patterns: {
      javascript: '/<W+>/gi',
      python: 'r"<W+>"',
      php: '/<W+>/i',
      java: '<W+>',
    },
  },
  {
    id: 'html-textarea',
    title: '匹配textarea标签',
    category: 'HTML相关',
    description: '匹配textarea标签',
    patterns: {
      javascript: '/<textarea[^>]*>[sS]*?<\\/[^>]*textarea>/gi',
      python: 'r"<textarea[^>]*>[sS]*?</[^>]*textarea>"',
      php: '/<textarea[^>]*>[sS]*?<\\/[^>]*textarea>/i',
      java: '<textarea[^>]*>[sS]*?</[^>]*textarea>',
    },
  },
];

/** 按分类分组，保持 CAT_ORDER 的顺序 */
export const REGEX_PRESET_GROUPS = REGEX_CATEGORIES.map((category) => ({
  category,
  items: REGEX_PRESETS.filter((preset) => preset.category === category),
}));
