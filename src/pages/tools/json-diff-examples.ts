/**
 * 「文本/JSON Diff」的内置示例，内容沿用 FeHelper 的同名示例
 * （用户信息 / 商品数据 / 配置选项 / API 响应 + 四段文本）。
 * 对象在填充时按 2 空格缩进序列化，文本原样填入。
 */
export interface DiffExample {
  key: string;
  /** i18n key */
  label: string;
  left: unknown;
  right: unknown;
}

export const JSON_EXAMPLES: DiffExample[] = [
  {
    key: 'user',
    label: 'Diff-Example-User',
    left: {
      id: 1001,
      name: '张三',
      age: 28,
      email: 'zhangsan@example.com',
      address: { city: '北京', district: '朝阳区', street: '建国路88号' },
      tags: ['前端', 'JavaScript', 'Vue'],
      isActive: true,
      lastLogin: '2023-01-15T08:30:00Z',
    },
    right: {
      id: 1001,
      name: '张三',
      age: 30,
      email: 'zhangsan@example.com',
      address: { city: '上海', district: '浦东新区', street: '建国路88号' },
      tags: ['前端', 'JavaScript', 'React'],
      isActive: true,
      lastLogin: '2023-02-20T10:45:00Z',
    },
  },
  {
    key: 'product',
    label: 'Diff-Example-Product',
    left: {
      products: [
        {
          id: 'p001',
          name: '智能手机',
          price: 4999,
          inventory: 100,
          category: '电子产品',
          specs: {
            brand: '小米',
            model: 'Mi 11',
            color: '黑色',
            storage: '128GB',
          },
        },
        {
          id: 'p002',
          name: '笔记本电脑',
          price: 6999,
          inventory: 50,
          category: '电子产品',
          specs: {
            brand: '联想',
            model: 'ThinkPad',
            color: '银色',
            storage: '512GB',
          },
        },
      ],
    },
    right: {
      products: [
        {
          id: 'p001',
          name: '智能手机',
          price: 5299,
          inventory: 85,
          category: '电子产品',
          specs: {
            brand: '小米',
            model: 'Mi 11 Pro',
            color: '蓝色',
            storage: '256GB',
          },
        },
        {
          id: 'p002',
          name: '笔记本电脑',
          price: 6999,
          inventory: 50,
          category: '电子产品',
          specs: {
            brand: '联想',
            model: 'ThinkPad',
            color: '银色',
            storage: '512GB',
          },
        },
      ],
    },
  },
  {
    key: 'config',
    label: 'Diff-Example-Config',
    left: {
      appConfig: {
        theme: 'light',
        language: 'zh-CN',
        notifications: { email: true, push: true, sms: false },
        security: {
          twoFactorAuth: true,
          passwordExpiry: 90,
          ipRestriction: false,
        },
        performance: {
          cacheEnabled: true,
          compressionLevel: 'high',
          preload: ['home', 'dashboard'],
        },
      },
    },
    right: {
      appConfig: {
        theme: 'dark',
        language: 'zh-CN',
        notifications: { email: true, push: false, sms: true },
        security: {
          twoFactorAuth: true,
          passwordExpiry: 60,
          ipRestriction: true,
        },
        performance: {
          cacheEnabled: true,
          compressionLevel: 'medium',
          preload: ['home', 'profile', 'dashboard'],
        },
      },
    },
  },
  {
    key: 'api',
    label: 'Diff-Example-Api',
    left: {
      status: 'success',
      code: 200,
      data: {
        users: [
          { id: 1, name: '李明', role: 'admin' },
          { id: 2, name: '王芳', role: 'user' },
          { id: 3, name: '赵强', role: 'editor' },
        ],
        pagination: { total: 25, page: 1, limit: 10 },
        timestamp: 1642558132,
        version: '1.0.0',
      },
    },
    right: {
      status: 'success',
      code: 200,
      data: {
        users: [
          { id: 1, name: '李明', role: 'admin' },
          { id: 2, name: '王芳', role: 'user' },
          { id: 3, name: '赵强', role: 'moderator' },
        ],
        pagination: { total: 28, page: 1, limit: 10 },
        timestamp: 1652558132,
        version: '1.2.0',
      },
    },
  },
];

export const TEXT_EXAMPLES: DiffExample[] = [
  {
    key: 'markdown',
    label: 'Diff-Example-Markdown',
    left: '# 发布说明\n\n- 支持 JSON 自动格式化\n- 支持 URL 解码\n- 支持 BigInt\n\n> 如需升级，请重新打开扩展。',
    right:
      '# 发布说明\n\n- 支持 JSON 自动格式化\n- 支持 URL / Unicode 解码\n- 支持 BigInt\n- 新增任意文本对比\n\n> 如需升级，请重新打开扩展。',
  },
  {
    key: 'nginx',
    label: 'Diff-Example-Nginx',
    left: 'server {\n    listen 80;\n    server_name fehelper.local;\n    location /api {\n        proxy_pass http://127.0.0.1:3000;\n    }\n}',
    right:
      'server {\n    listen 443 ssl;\n    server_name fehelper.local;\n    location /api {\n        proxy_pass http://127.0.0.1:3100;\n        proxy_set_header X-Env preview;\n    }\n}',
  },
  {
    key: 'html',
    label: 'Diff-Example-Html',
    left: '<section class="hero">\n  <h1>FeHelper</h1>\n  <p>JSON 比对工具</p>\n</section>',
    right:
      '<section class="hero hero-compact">\n  <h1>FeHelper</h1>\n  <p>内容比对工具</p>\n  <button>立即试用</button>\n</section>',
  },
  {
    key: 'log',
    label: 'Diff-Example-Log',
    left: '2026-06-12 10:01:22 INFO boot start\n2026-06-12 10:01:23 INFO cache warmup done\n2026-06-12 10:01:24 WARN fallback to legacy parser',
    right:
      '2026-06-12 10:01:22 INFO boot start\n2026-06-12 10:01:23 INFO cache warmup done\n2026-06-12 10:01:24 INFO switch to runtime parser\n2026-06-12 10:01:25 INFO boot success',
  },
];

/** 示例填进编辑器时的文本形态 */
export const exampleText = (value: unknown) =>
  typeof value === 'string' ? value : JSON.stringify(value, null, 2);
