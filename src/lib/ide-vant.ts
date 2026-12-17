/**
 * Vant 补全：`<van-*` 移动端组件标签、常用属性 / 事件，以及 showToast / showDialog 等脚本 API。
 */
import {
  registerVueUiCompletion,
  type VueUiLibraryConfig,
} from './ide-vue-ui-completion';

const VANT_CONFIG: VueUiLibraryConfig = {
  id: 'vant',
  tagPrefixes: ['van-'],
  tags: [
    { name: 'van-button', detail: '按钮' },
    { name: 'van-cell', detail: '单元格' },
    { name: 'van-cell-group', detail: '单元格组' },
    { name: 'van-icon', selfClosing: true, detail: '图标' },
    { name: 'van-image', detail: '图片' },
    { name: 'van-field', selfClosing: true, detail: '输入框' },
    { name: 'van-form', detail: '表单' },
    { name: 'van-popup', detail: '弹出层' },
    { name: 'van-dialog', detail: '对话框' },
    { name: 'van-action-sheet', detail: '动作面板' },
    { name: 'van-nav-bar', detail: '导航栏' },
    { name: 'van-tabbar', detail: '标签栏' },
    { name: 'van-tabbar-item', detail: '标签栏项' },
    { name: 'van-tabs', detail: '标签页' },
    { name: 'van-tab', detail: '标签页项' },
    { name: 'van-list', detail: '列表' },
    { name: 'van-pull-refresh', detail: '下拉刷新' },
    { name: 'van-loading', selfClosing: true, detail: '加载中' },
    { name: 'van-skeleton', selfClosing: true, detail: '骨架屏' },
    { name: 'van-empty', detail: '空状态' },
    { name: 'van-search', detail: '搜索' },
    { name: 'van-swipe', detail: '轮播' },
    { name: 'van-swipe-cell', detail: '滑动单元格' },
    { name: 'van-stepper', selfClosing: true, detail: '步进器' },
    { name: 'van-checkbox', detail: '复选框' },
    { name: 'van-checkbox-group', detail: '复选框组' },
    { name: 'van-radio', detail: '单选框' },
    { name: 'van-radio-group', detail: '单选框组' },
    { name: 'van-switch', selfClosing: true, detail: '开关' },
    { name: 'van-slider', selfClosing: true, detail: '滑块' },
    { name: 'van-rate', selfClosing: true, detail: '评分' },
    { name: 'van-uploader', detail: '文件上传' },
    { name: 'van-picker', detail: '选择器' },
    { name: 'van-date-picker', detail: '日期选择' },
    { name: 'van-time-picker', detail: '时间选择' },
    { name: 'van-calendar', detail: '日历' },
    { name: 'van-cascader', detail: '级联选择' },
    { name: 'van-area', detail: '省市区选择' },
    { name: 'van-collapse', detail: '折叠面板' },
    { name: 'van-collapse-item', detail: '折叠面板项' },
    { name: 'van-tag', detail: '标签' },
    { name: 'van-badge', detail: '徽标' },
    { name: 'van-divider', selfClosing: true, detail: '分割线' },
    { name: 'van-grid', detail: '宫格' },
    { name: 'van-grid-item', detail: '宫格项' },
    { name: 'van-sticky', detail: '粘性布局' },
    { name: 'van-index-bar', detail: '索引栏' },
    { name: 'van-index-anchor', detail: '索引锚点' },
    { name: 'van-dropdown-menu', detail: '下拉菜单' },
    { name: 'van-dropdown-item', detail: '下拉菜单项' },
    { name: 'van-progress', selfClosing: true, detail: '进度条' },
    { name: 'van-circle', selfClosing: true, detail: '环形进度条' },
    { name: 'van-count-down', detail: '倒计时' },
    { name: 'van-config-provider', detail: '全局配置' },
  ],
  attrs: [],
  tagAttrs: {
    'van-button': [
      { name: 'type', detail: '按钮类型', body: 'type="${1:primary}"' },
      { name: 'plain', detail: '朴素按钮' },
      { name: 'hairline', detail: '细边框' },
      { name: 'round', detail: '圆角按钮' },
      { name: 'block', detail: '块级按钮' },
      { name: 'size', detail: '尺寸', body: 'size="${1:normal}"' },
      { name: 'icon', detail: '图标名称', body: 'icon="${1:search}"' },
      { name: 'loading', detail: '加载中' },
      { name: 'disabled', detail: '禁用' },
      { name: '@click', detail: '点击事件', body: '@click="${1:handleClick}"' },
    ],
    'van-cell': [
      { name: 'title', detail: '标题', body: 'title="${1:标题}"' },
      { name: 'value', detail: '右侧内容', body: 'value="${1:内容}"' },
      { name: 'label', detail: '描述信息', body: 'label="${1:描述}"' },
      { name: 'icon', detail: '左侧图标', body: 'icon="${1:search}"' },
      { name: 'is-link', detail: '显示箭头' },
      { name: 'clickable', detail: '可点击' },
      { name: 'to', detail: '跳转路由', body: 'to="${1:/home}"' },
      { name: '@click', detail: '点击事件', body: '@click="${1:handleClick}"' },
    ],
    'van-cell-group': [
      { name: 'inset', detail: '卡片风格' },
      { name: 'title', detail: '分组标题', body: 'title="${1:分组}"' },
      { name: 'border', detail: '显示外边框' },
    ],
    'van-field': [
      { name: 'v-model', detail: '绑定值', body: 'v-model="${1:value}"' },
      { name: 'label', detail: '左侧标签', body: 'label="${1:名称}"' },
      {
        name: 'placeholder',
        detail: '占位文本',
        body: 'placeholder="${1:请输入}"',
      },
      { name: 'type', detail: '输入类型', body: 'type="${1:text}"' },
      { name: 'name', detail: '字段名', body: 'name="${1:field}"' },
      { name: 'clearable', detail: '可清空' },
      { name: 'required', detail: '必填' },
      { name: 'left-icon', detail: '左侧图标' },
      { name: 'right-icon', detail: '右侧图标' },
      { name: 'autosize', detail: '自适应高度' },
      { name: ':rules', detail: '校验规则', body: ':rules="${1:rules}"' },
      { name: '@blur', detail: '失焦事件', body: '@blur="${1:handleBlur}"' },
      {
        name: '@update:model-value',
        detail: '值更新',
        body: '@update:model-value="${1:handleChange}"',
      },
    ],
    'van-form': [
      {
        name: '@submit',
        detail: '提交事件',
        body: '@submit="${1:handleSubmit}"',
      },
      {
        name: '@failed',
        detail: '校验失败',
        body: '@failed="${1:handleFailed}"',
      },
      { name: 'show-error', detail: '显示错误提示' },
      {
        name: 'validate-trigger',
        detail: '校验时机',
        body: 'validate-trigger="${1:onBlur}"',
      },
    ],
    'van-popup': [
      {
        name: 'v-model:show',
        detail: '是否显示',
        body: 'v-model:show="${1:show}"',
      },
      { name: 'position', detail: '弹出位置', body: 'position="${1:bottom}"' },
      { name: 'round', detail: '圆角' },
      { name: 'closeable', detail: '可关闭' },
      { name: 'overlay', detail: '显示遮罩' },
      { name: 'duration', detail: '动画时长', body: 'duration="${1:0.3}"' },
      { name: '@close', detail: '关闭事件', body: '@close="${1:handleClose}"' },
    ],
    'van-dialog': [
      {
        name: 'v-model:show',
        detail: '是否显示',
        body: 'v-model:show="${1:show}"',
      },
      { name: 'title', detail: '标题', body: 'title="${1:提示}"' },
      { name: 'message', detail: '内容', body: 'message="${1:确认操作吗？}"' },
      { name: 'show-cancel-button', detail: '显示取消按钮' },
      {
        name: 'confirm-button-text',
        detail: '确认按钮文本',
        body: 'confirm-button-text="${1:确认}"',
      },
      {
        name: 'cancel-button-text',
        detail: '取消按钮文本',
        body: 'cancel-button-text="${1:取消}"',
      },
      {
        name: '@confirm',
        detail: '确认事件',
        body: '@confirm="${1:handleConfirm}"',
      },
      {
        name: '@cancel',
        detail: '取消事件',
        body: '@cancel="${1:handleCancel}"',
      },
    ],
    'van-action-sheet': [
      {
        name: 'v-model:show',
        detail: '是否显示',
        body: 'v-model:show="${1:show}"',
      },
      { name: ':actions', detail: '菜单项', body: ':actions="${1:actions}"' },
      {
        name: 'cancel-text',
        detail: '取消文案',
        body: 'cancel-text="${1:取消}"',
      },
      {
        name: '@select',
        detail: '选中事件',
        body: '@select="${1:handleSelect}"',
      },
      {
        name: '@cancel',
        detail: '取消事件',
        body: '@cancel="${1:handleCancel}"',
      },
    ],
    'van-nav-bar': [
      { name: 'title', detail: '标题', body: 'title="${1:标题}"' },
      { name: 'left-text', detail: '左侧文案', body: 'left-text="${1:返回}"' },
      { name: 'left-arrow', detail: '显示返回箭头' },
      { name: 'fixed', detail: '固定' },
      { name: 'placeholder', detail: '占位' },
      {
        name: '@click-left',
        detail: '左侧点击',
        body: '@click-left="${1:handleBack}"',
      },
      {
        name: '@click-right',
        detail: '右侧点击',
        body: '@click-right="${1:handleRight}"',
      },
    ],
    'van-tabbar': [
      { name: 'v-model', detail: '当前激活项', body: 'v-model="${1:active}"' },
      { name: 'fixed', detail: '固定' },
      { name: 'placeholder', detail: '占位' },
      { name: 'border', detail: '显示边框' },
      {
        name: '@change',
        detail: '切换事件',
        body: '@change="${1:handleChange}"',
      },
    ],
    'van-tabbar-item': [
      { name: 'name', detail: '标签名', body: 'name="${1:home}"' },
      { name: 'icon', detail: '图标', body: 'icon="${1:home-o}"' },
      { name: 'dot', detail: '显示红点' },
      { name: ':badge', detail: '徽标内容', body: ':badge="${1:badge}"' },
      { name: 'to', detail: '跳转路由', body: 'to="${1:/home}"' },
    ],
    'van-tabs': [
      {
        name: 'v-model:active',
        detail: '激活项',
        body: 'v-model:active="${1:active}"',
      },
      { name: 'type', detail: '页签类型', body: 'type="${1:line}"' },
      { name: 'sticky', detail: '吸顶' },
      { name: 'swipeable', detail: '可滑动切换' },
      {
        name: '@change',
        detail: '切换事件',
        body: '@change="${1:handleChange}"',
      },
    ],
    'van-tab': [
      { name: 'title', detail: '标题', body: 'title="${1:标签}"' },
      { name: 'name', detail: '标签名', body: 'name="${1:tab}"' },
      { name: 'disabled', detail: '禁用' },
    ],
    'van-list': [
      {
        name: 'v-model:loading',
        detail: '加载状态',
        body: 'v-model:loading="${1:loading}"',
      },
      {
        name: 'v-model:error',
        detail: '加载失败',
        body: 'v-model:error="${1:error}"',
      },
      {
        name: ':finished',
        detail: '是否加载完成',
        body: ':finished="${1:finished}"',
      },
      {
        name: 'finished-text',
        detail: '完成文案',
        body: 'finished-text="${1:没有更多了}"',
      },
      { name: 'immediate-check', detail: '立即检查' },
      { name: '@load', detail: '加载事件', body: '@load="${1:handleLoad}"' },
    ],
    'van-pull-refresh': [
      {
        name: 'v-model',
        detail: '刷新状态',
        body: 'v-model="${1:refreshing}"',
      },
      {
        name: 'success-text',
        detail: '成功文案',
        body: 'success-text="${1:刷新成功}"',
      },
      {
        name: '@refresh',
        detail: '刷新事件',
        body: '@refresh="${1:handleRefresh}"',
      },
    ],
    'van-search': [
      { name: 'v-model', detail: '搜索关键词', body: 'v-model="${1:keyword}"' },
      {
        name: 'placeholder',
        detail: '占位文本',
        body: 'placeholder="${1:请输入搜索关键词}"',
      },
      { name: 'show-action', detail: '显示取消按钮' },
      {
        name: 'action-text',
        detail: '取消文案',
        body: 'action-text="${1:取消}"',
      },
      {
        name: '@search',
        detail: '搜索事件',
        body: '@search="${1:handleSearch}"',
      },
      {
        name: '@cancel',
        detail: '取消事件',
        body: '@cancel="${1:handleCancel}"',
      },
      { name: '@clear', detail: '清空事件', body: '@clear="${1:handleClear}"' },
    ],
    'van-swipe': [
      {
        name: ':autoplay',
        detail: '自动轮播毫秒',
        body: ':autoplay="${1:3000}"',
      },
      { name: 'vertical', detail: '纵向轮播' },
      { name: ':loop', detail: '循环轮播', body: ':loop="${1:true}"' },
      { name: 'lazy-render', detail: '延迟渲染' },
      {
        name: '@change',
        detail: '切换事件',
        body: '@change="${1:handleChange}"',
      },
    ],
    'van-swipe-cell': [
      { name: 'left-width', detail: '左侧滑动宽度' },
      { name: 'right-width', detail: '右侧滑动宽度' },
      { name: '#right', detail: '右侧插槽', body: '#right="${1}"' },
      { name: '#left', detail: '左侧插槽', body: '#left="${1}"' },
    ],
    'van-stepper': [
      { name: 'v-model', detail: '绑定值', body: 'v-model="${1:value}"' },
      { name: ':min', detail: '最小值', body: ':min="${1:0}"' },
      { name: ':max', detail: '最大值', body: ':max="${1:99}"' },
      { name: ':step', detail: '步长', body: ':step="${1:1}"' },
      { name: 'integer', detail: '只允许整数' },
      { name: 'disabled', detail: '禁用' },
    ],
    'van-checkbox': [
      { name: 'v-model', detail: '绑定值', body: 'v-model="${1:checked}"' },
      { name: 'shape', detail: '形状', body: 'shape="${1:round}"' },
      { name: 'disabled', detail: '禁用' },
      {
        name: 'checked-color',
        detail: '选中颜色',
        body: 'checked-color="${1:#1989fa}"',
      },
    ],
    'van-checkbox-group': [
      { name: 'v-model', detail: '绑定值', body: 'v-model="${1:checked}"' },
      { name: 'max', detail: '最大选中数', body: 'max="${1:3}"' },
      {
        name: 'direction',
        detail: '排列方向',
        body: 'direction="${1:horizontal}"',
      },
      {
        name: '@change',
        detail: '变化事件',
        body: '@change="${1:handleChange}"',
      },
    ],
    'van-radio': [
      { name: 'name', detail: '选项值', body: 'name="${1:value}"' },
      { name: 'disabled', detail: '禁用' },
      {
        name: 'checked-color',
        detail: '选中颜色',
        body: 'checked-color="${1:#1989fa}"',
      },
    ],
    'van-radio-group': [
      { name: 'v-model', detail: '绑定值', body: 'v-model="${1:value}"' },
      {
        name: 'direction',
        detail: '排列方向',
        body: 'direction="${1:horizontal}"',
      },
      {
        name: '@change',
        detail: '变化事件',
        body: '@change="${1:handleChange}"',
      },
    ],
    'van-switch': [
      { name: 'v-model', detail: '绑定值', body: 'v-model="${1:checked}"' },
      { name: 'size', detail: '尺寸', body: 'size="${1:24px}"' },
      {
        name: 'active-color',
        detail: '开启颜色',
        body: 'active-color="${1:#1989fa}"',
      },
      {
        name: 'inactive-color',
        detail: '关闭颜色',
        body: 'inactive-color="${1:#dcdee0}"',
      },
      { name: 'disabled', detail: '禁用' },
    ],
    'van-uploader': [
      { name: 'v-model', detail: '文件列表', body: 'v-model="${1:fileList}"' },
      { name: 'accept', detail: '文件类型', body: 'accept="${1:image/*}"' },
      { name: ':max-count', detail: '最大数量', body: ':max-count="${1:9}"' },
      { name: 'multiple', detail: '多选' },
      { name: 'preview-image', detail: '预览图' },
      {
        name: '@after-read',
        detail: '读取完成',
        body: '@after-read="${1:handleRead}"',
      },
    ],
    'van-collapse': [
      { name: 'v-model', detail: '展开项', body: 'v-model="${1:activeNames}"' },
      { name: 'accordion', detail: '手风琴模式' },
      {
        name: '@change',
        detail: '变化事件',
        body: '@change="${1:handleChange}"',
      },
    ],
    'van-collapse-item': [
      { name: 'title', detail: '标题', body: 'title="${1:标题}"' },
      { name: 'name', detail: '唯一标识', body: 'name="${1:item}"' },
      { name: 'icon', detail: '图标' },
      { name: 'disabled', detail: '禁用' },
    ],
    'van-grid': [
      { name: ':column-num', detail: '列数', body: ':column-num="${1:4}"' },
      { name: ':gutter', detail: '间隔', body: ':gutter="${1:8}"' },
      { name: 'border', detail: '显示边框' },
      { name: 'clickable', detail: '可点击' },
    ],
    'van-grid-item': [
      { name: 'icon', detail: '图标', body: 'icon="${1:search}"' },
      { name: 'text', detail: '文字', body: 'text="${1:文字}"' },
      { name: 'to', detail: '跳转路由', body: 'to="${1:/home}"' },
      { name: '@click', detail: '点击事件', body: '@click="${1:handleClick}"' },
    ],
    'van-dropdown-menu': [
      {
        name: 'active-color',
        detail: '高亮颜色',
        body: 'active-color="${1:#1989fa}"',
      },
      { name: 'close-on-click-outside', detail: '点击外部关闭' },
    ],
    'van-dropdown-item': [
      { name: 'v-model', detail: '绑定值', body: 'v-model="${1:value}"' },
      { name: ':options', detail: '选项', body: ':options="${1:options}"' },
      { name: 'title', detail: '标题', body: 'title="${1:筛选}"' },
      {
        name: '@change',
        detail: '变化事件',
        body: '@change="${1:handleChange}"',
      },
    ],
    'van-progress': [
      {
        name: ':percentage',
        detail: '进度百分比',
        body: ':percentage="${1:50}"',
      },
      { name: 'stroke-width', detail: '线宽', body: 'stroke-width="${1:4}"' },
      { name: 'color', detail: '颜色', body: 'color="${1:#1989fa}"' },
      { name: 'show-pivot', detail: '显示进度文字' },
    ],
  },
  apis: [
    {
      name: 'showToast',
      detail: 'Vant: showToast',
      body: "showToast('${1:提示内容}')",
    },
    {
      name: 'showSuccessToast',
      detail: 'Vant: showSuccessToast',
      body: "showSuccessToast('${1:操作成功}')",
    },
    {
      name: 'showFailToast',
      detail: 'Vant: showFailToast',
      body: "showFailToast('${1:操作失败}')",
    },
    {
      name: 'showLoadingToast',
      detail: 'Vant: showLoadingToast',
      body: "showLoadingToast({\n\tmessage: '${1:加载中...}',\n\tforbidClick: true,\n})",
    },
    {
      name: 'showDialog',
      detail: 'Vant: showDialog',
      body: "showDialog({\n\ttitle: '${1:提示}',\n\tmessage: '${2:确认操作吗？}',\n\tshowCancelButton: true,\n}).then(() => {\n\t${0}\n})",
    },
    {
      name: 'showConfirmDialog',
      detail: 'Vant: showConfirmDialog',
      body: "showConfirmDialog({\n\ttitle: '${1:确认操作？}',\n\tmessage: '${2:确认内容}',\n}).then(() => {\n\t${0}\n})",
    },
    {
      name: 'showNotify',
      detail: 'Vant: showNotify',
      body: "showNotify({\n\ttype: '${1:primary}',\n\tmessage: '${2:通知内容}',\n})",
    },
    {
      name: 'closeToast',
      detail: 'Vant: closeToast',
      body: 'closeToast()',
    },
    {
      name: 'showImagePreview',
      detail: 'Vant: showImagePreview',
      body: "showImagePreview(['${1:url}'])",
    },
  ],
};

let disposable: { dispose(): void } | null = null;

export function installIdeVant() {
  if (disposable) return;
  disposable = registerVueUiCompletion(VANT_CONFIG);
}

export function uninstallIdeVant() {
  disposable?.dispose();
  disposable = null;
}
