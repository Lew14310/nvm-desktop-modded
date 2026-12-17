/**
 * Ant Design Vue 补全：`<a-*` 组件标签、常用属性 / 事件，以及 message / Modal 等脚本 API。
 */
import {
  registerVueUiCompletion,
  type VueUiLibraryConfig,
} from './ide-vue-ui-completion';

const ANT_DESIGN_VUE_CONFIG: VueUiLibraryConfig = {
  id: 'ant-design-vue',
  tagPrefixes: ['a-'],
  tags: [
    { name: 'a-button', detail: '按钮' },
    { name: 'a-typography-title', detail: '标题' },
    { name: 'a-typography-text', detail: '文本' },
    { name: 'a-typography-paragraph', detail: '段落' },
    { name: 'a-input', selfClosing: true, detail: '输入框' },
    { name: 'a-input-password', selfClosing: true, detail: '密码输入框' },
    { name: 'a-input-search', selfClosing: true, detail: '搜索输入框' },
    { name: 'a-textarea', selfClosing: true, detail: '多行输入' },
    { name: 'a-input-number', selfClosing: true, detail: '数字输入框' },
    { name: 'a-select', detail: '下拉选择' },
    { name: 'a-select-option', selfClosing: true, detail: '下拉选项' },
    { name: 'a-tree-select', selfClosing: true, detail: '树形选择' },
    { name: 'a-cascader', selfClosing: true, detail: '级联选择' },
    { name: 'a-table', detail: '表格' },
    { name: 'a-form', detail: '表单' },
    { name: 'a-form-item', detail: '表单项' },
    { name: 'a-modal', detail: '对话框' },
    { name: 'a-drawer', detail: '抽屉' },
    { name: 'a-card', detail: '卡片' },
    { name: 'a-row', detail: '栅格行' },
    { name: 'a-col', detail: '栅格列' },
    { name: 'a-space', detail: '间距' },
    { name: 'a-layout', detail: '布局' },
    { name: 'a-layout-header', detail: '布局头部' },
    { name: 'a-layout-sider', detail: '侧边栏' },
    { name: 'a-layout-content', detail: '布局内容' },
    { name: 'a-layout-footer', detail: '布局底部' },
    { name: 'a-tag', detail: '标签' },
    { name: 'a-badge', detail: '徽标' },
    { name: 'a-tooltip', detail: '文字提示' },
    { name: 'a-popover', detail: '气泡卡片' },
    { name: 'a-popconfirm', detail: '气泡确认框' },
    { name: 'a-dropdown', detail: '下拉菜单' },
    { name: 'a-menu', detail: '导航菜单' },
    { name: 'a-menu-item', detail: '菜单项' },
    { name: 'a-sub-menu', detail: '子菜单' },
    { name: 'a-tabs', detail: '标签页' },
    { name: 'a-tab-pane', detail: '标签页面板' },
    { name: 'a-pagination', selfClosing: true, detail: '分页' },
    { name: 'a-date-picker', selfClosing: true, detail: '日期选择器' },
    { name: 'a-range-picker', selfClosing: true, detail: '日期范围选择器' },
    { name: 'a-time-picker', selfClosing: true, detail: '时间选择器' },
    { name: 'a-switch', selfClosing: true, detail: '开关' },
    { name: 'a-radio', detail: '单选框' },
    { name: 'a-radio-group', detail: '单选框组' },
    { name: 'a-radio-button', detail: '单选按钮' },
    { name: 'a-checkbox', detail: '复选框' },
    { name: 'a-checkbox-group', detail: '复选框组' },
    { name: 'a-slider', selfClosing: true, detail: '滑块' },
    { name: 'a-rate', selfClosing: true, detail: '评分' },
    { name: 'a-upload', detail: '上传' },
    { name: 'a-tree', detail: '树形控件' },
    { name: 'a-descriptions', detail: '描述列表' },
    { name: 'a-descriptions-item', detail: '描述项' },
    { name: 'a-image', detail: '图片' },
    { name: 'a-empty', detail: '空状态' },
    { name: 'a-alert', detail: '警告提示' },
    { name: 'a-result', detail: '结果页' },
    { name: 'a-skeleton', detail: '骨架屏' },
    { name: 'a-breadcrumb', detail: '面包屑' },
    { name: 'a-breadcrumb-item', detail: '面包屑项' },
    { name: 'a-steps', detail: '步骤条' },
    { name: 'a-step', detail: '步骤' },
    { name: 'a-timeline', detail: '时间线' },
    { name: 'a-timeline-item', detail: '时间线项' },
    { name: 'a-divider', selfClosing: true, detail: '分割线' },
    { name: 'a-avatar', detail: '头像' },
    { name: 'a-collapse', detail: '折叠面板' },
    { name: 'a-collapse-panel', detail: '折叠面板项' },
    { name: 'a-carousel', detail: '走马灯' },
    { name: 'a-list', detail: '列表' },
    { name: 'a-list-item', detail: '列表项' },
    { name: 'a-statistic', detail: '统计数值' },
    { name: 'a-config-provider', detail: '全局配置' },
  ],
  attrs: [],
  tagAttrs: {
    'a-button': [
      { name: 'type', detail: '按钮类型', body: 'type="${1:primary}"' },
      { name: 'danger', detail: '危险按钮' },
      { name: 'ghost', detail: '幽灵按钮' },
      { name: 'size', detail: '尺寸', body: 'size="${1:middle}"' },
      { name: ':loading', detail: '加载中', body: ':loading="${1:loading}"' },
      {
        name: 'html-type',
        detail: '原生类型',
        body: 'html-type="${1:button}"',
      },
      { name: 'shape', detail: '按钮形状', body: 'shape="${1:round}"' },
      { name: 'block', detail: '占满宽度' },
      { name: '@click', detail: '点击事件', body: '@click="${1:handleClick}"' },
    ],
    'a-input': [
      {
        name: 'v-model:value',
        detail: '绑定值',
        body: 'v-model:value="${1:value}"',
      },
      {
        name: 'placeholder',
        detail: '占位文本',
        body: 'placeholder="${1:请输入}"',
      },
      { name: 'allow-clear', detail: '可清空' },
      { name: 'size', detail: '尺寸', body: 'size="${1:middle}"' },
      { name: 'disabled', detail: '禁用' },
      { name: 'maxlength', detail: '最大长度', body: 'maxlength="${1:50}"' },
      { name: 'show-count', detail: '显示字数' },
      {
        name: '@change',
        detail: '变化事件',
        body: '@change="${1:handleChange}"',
      },
      {
        name: '@press-enter',
        detail: '回车事件',
        body: '@press-enter="${1:handleEnter}"',
      },
    ],
    'a-select': [
      {
        name: 'v-model:value',
        detail: '绑定值',
        body: 'v-model:value="${1:value}"',
      },
      { name: ':options', detail: '选项数据', body: ':options="${1:options}"' },
      {
        name: 'placeholder',
        detail: '占位文本',
        body: 'placeholder="${1:请选择}"',
      },
      { name: 'allow-clear', detail: '可清空' },
      { name: 'show-search', detail: '可搜索' },
      { name: 'mode', detail: '选择模式', body: 'mode="${1:multiple}"' },
      { name: 'size', detail: '尺寸', body: 'size="${1:middle}"' },
      { name: 'disabled', detail: '禁用' },
      {
        name: '@change',
        detail: '变化事件',
        body: '@change="${1:handleChange}"',
      },
    ],
    'a-select-option': [
      { name: ':value', detail: '选项值', body: ':value="${1:value}"' },
      { name: ':label', detail: '显示文本', body: ':label="${1:label}"' },
      { name: 'disabled', detail: '禁用' },
    ],
    'a-table': [
      { name: ':columns', detail: '列配置', body: ':columns="${1:columns}"' },
      {
        name: ':data-source',
        detail: '数据源',
        body: ':data-source="${1:list}"',
      },
      { name: 'row-key', detail: '行 key', body: 'row-key="${1:id}"' },
      {
        name: ':pagination',
        detail: '分页配置',
        body: ':pagination="{ pageSize: ${1:10} }"',
      },
      { name: ':loading', detail: '加载中', body: ':loading="${1:loading}"' },
      { name: 'bordered', detail: '带边框' },
      { name: 'size', detail: '尺寸', body: 'size="${1:middle}"' },
      {
        name: ':scroll',
        detail: '滚动配置',
        body: ':scroll="{ x: ${1:800} }"',
      },
      {
        name: ':row-selection',
        detail: '行选择',
        body: ':row-selection="${1:rowSelection}"',
      },
    ],
    'a-form': [
      { name: ':model', detail: '表单数据', body: ':model="${1:form}"' },
      { name: ':rules', detail: '校验规则', body: ':rules="${1:rules}"' },
      { name: 'layout', detail: '布局', body: 'layout="${1:horizontal}"' },
      {
        name: ':label-col',
        detail: '标签列配置',
        body: ':label-col="{ span: ${1:6} }"',
      },
      {
        name: ':wrapper-col',
        detail: '内容列配置',
        body: ':wrapper-col="{ span: ${1:18} }"',
      },
      {
        name: '@finish',
        detail: '提交成功',
        body: '@finish="${1:handleSubmit}"',
      },
      {
        name: '@finish-failed',
        detail: '提交失败',
        body: '@finish-failed="${1:handleFailed}"',
      },
    ],
    'a-form-item': [
      { name: 'name', detail: '字段名', body: 'name="${1:field}"' },
      { name: 'label', detail: '标签文本', body: 'label="${1:名称}"' },
      { name: ':rules', detail: '校验规则', body: ':rules="${1:rules}"' },
      { name: 'required', detail: '必填' },
    ],
    'a-modal': [
      {
        name: 'v-model:open',
        detail: '是否打开',
        body: 'v-model:open="${1:open}"',
      },
      { name: 'title', detail: '标题', body: 'title="${1:标题}"' },
      { name: 'width', detail: '宽度', body: 'width="${1:520}"' },
      { name: ':footer', detail: '底部内容', body: ':footer="${1:null}"' },
      {
        name: ':confirm-loading',
        detail: '确认按钮加载',
        body: ':confirm-loading="${1:confirmLoading}"',
      },
      { name: 'destroy-on-close', detail: '关闭后销毁' },
      {
        name: ':mask-closable',
        detail: '点击遮罩关闭',
        body: ':mask-closable="${1:false}"',
      },
      { name: '@ok', detail: '确认事件', body: '@ok="${1:handleOk}"' },
      {
        name: '@cancel',
        detail: '取消事件',
        body: '@cancel="${1:handleCancel}"',
      },
    ],
    'a-drawer': [
      {
        name: 'v-model:open',
        detail: '是否打开',
        body: 'v-model:open="${1:open}"',
      },
      { name: 'title', detail: '标题', body: 'title="${1:标题}"' },
      { name: 'width', detail: '宽度', body: 'width="${1:400}"' },
      { name: 'placement', detail: '弹出位置', body: 'placement="${1:right}"' },
      { name: '@close', detail: '关闭事件', body: '@close="${1:handleClose}"' },
    ],
    'a-card': [
      { name: 'title', detail: '卡片标题', body: 'title="${1:标题}"' },
      { name: 'bordered', detail: '带边框' },
      { name: 'size', detail: '尺寸', body: 'size="${1:default}"' },
      { name: '#extra', detail: '右上角插槽', body: '#extra="${1}"' },
    ],
    'a-col': [
      { name: ':span', detail: '栅格宽度', body: ':span="${1:12}"' },
      { name: ':xs', detail: '超小屏', body: ':xs="${1:24}"' },
      { name: ':sm', detail: '小屏', body: ':sm="${1:12}"' },
      { name: ':md', detail: '中屏', body: ':md="${1:8}"' },
      { name: ':gutter', detail: '栅格间隔' },
    ],
    'a-row': [
      {
        name: ':gutter',
        detail: '栅格间隔',
        body: ':gutter="[${1:16}, ${2:16}]"',
      },
      { name: 'justify', detail: '水平对齐', body: 'justify="${1:center}"' },
      { name: 'align', detail: '垂直对齐', body: 'align="${1:middle}"' },
    ],
    'a-tag': [
      { name: 'color', detail: '标签颜色', body: 'color="${1:blue}"' },
      { name: 'closable', detail: '可关闭' },
      { name: 'bordered', detail: '带边框' },
      { name: '@close', detail: '关闭事件', body: '@close="${1:handleClose}"' },
    ],
    'a-date-picker': [
      {
        name: 'v-model:value',
        detail: '绑定值',
        body: 'v-model:value="${1:date}"',
      },
      {
        name: 'value-format',
        detail: '绑定值格式',
        body: 'value-format="${1:YYYY-MM-DD}"',
      },
      { name: 'format', detail: '显示格式', body: 'format="${1:YYYY-MM-DD}"' },
      {
        name: 'placeholder',
        detail: '占位文本',
        body: 'placeholder="${1:选择日期}"',
      },
      { name: 'allow-clear', detail: '可清空' },
      { name: 'show-time', detail: '显示时间' },
    ],
    'a-pagination': [
      {
        name: 'v-model:current',
        detail: '当前页',
        body: 'v-model:current="${1:page}"',
      },
      {
        name: 'v-model:page-size',
        detail: '每页条数',
        body: 'v-model:page-size="${1:pageSize}"',
      },
      { name: ':total', detail: '总条数', body: ':total="${1:total}"' },
      { name: 'show-size-changer', detail: '显示条数切换' },
      { name: 'show-quick-jumper', detail: '显示快速跳转' },
      {
        name: '@change',
        detail: '页码变化',
        body: '@change="${1:handlePageChange}"',
      },
    ],
    'a-switch': [
      {
        name: 'v-model:checked',
        detail: '绑定值',
        body: 'v-model:checked="${1:checked}"',
      },
      {
        name: 'checked-children',
        detail: '开启文本',
        body: 'checked-children="${1:开}"',
      },
      {
        name: 'un-checked-children',
        detail: '关闭文本',
        body: 'un-checked-children="${1:关}"',
      },
      { name: 'disabled', detail: '禁用' },
      {
        name: '@change',
        detail: '变化事件',
        body: '@change="${1:handleChange}"',
      },
    ],
    'a-checkbox': [
      {
        name: 'v-model:checked',
        detail: '绑定值',
        body: 'v-model:checked="${1:checked}"',
      },
      { name: 'disabled', detail: '禁用' },
      { name: 'indeterminate', detail: '不确定状态' },
    ],
    'a-radio': [
      { name: ':value', detail: '选项值', body: ':value="${1:value}"' },
      { name: 'disabled', detail: '禁用' },
    ],
    'a-radio-group': [
      {
        name: 'v-model:value',
        detail: '绑定值',
        body: 'v-model:value="${1:value}"',
      },
      {
        name: 'button-style',
        detail: '按钮样式',
        body: 'button-style="${1:solid}"',
      },
    ],
    'a-tabs': [
      {
        name: 'v-model:active-key',
        detail: '当前激活项',
        body: 'v-model:active-key="${1:activeKey}"',
      },
      { name: 'type', detail: '页签类型', body: 'type="${1:line}"' },
      {
        name: '@change',
        detail: '切换事件',
        body: '@change="${1:handleChange}"',
      },
    ],
    'a-tab-pane': [
      { name: 'key', detail: '页签 key', body: 'key="${1:tab1}"' },
      { name: 'tab', detail: '页签标题', body: 'tab="${1:标签页}"' },
      { name: 'disabled', detail: '禁用' },
    ],
    'a-upload': [
      { name: ':action', detail: '上传地址', body: ':action="${1:uploadUrl}"' },
      {
        name: ':file-list',
        detail: '文件列表',
        body: ':file-list="${1:fileList}"',
      },
      { name: 'multiple', detail: '多选文件' },
      { name: 'accept', detail: '文件类型', body: 'accept="${1:image/*}"' },
      {
        name: '@change',
        detail: '变化事件',
        body: '@change="${1:handleChange}"',
      },
    ],
  },
  apis: [
    {
      name: 'message',
      detail: 'ant-design-vue: message',
      body: "message.success('${1:操作成功}')",
    },
    {
      name: 'notification',
      detail: 'ant-design-vue: notification',
      body: "notification.open({\n\tmessage: '${1:通知标题}',\n\tdescription: '${2:通知内容}',\n})",
    },
    {
      name: 'Modal',
      detail: 'ant-design-vue: Modal',
      body: "Modal.confirm({\n\ttitle: '${1:确认操作？}',\n\tcontent: '${2:请输入确认信息}',\n\tonOk: () => {\n\t\t${0}\n\t},\n})",
    },
  ],
};

let disposable: { dispose(): void } | null = null;

export function installIdeAntDesignVue() {
  if (disposable) return;
  disposable = registerVueUiCompletion(ANT_DESIGN_VUE_CONFIG);
}

export function uninstallIdeAntDesignVue() {
  disposable?.dispose();
  disposable = null;
}
