/**
 * 桌面宠物「深深」：挂在应用最外层的悬浮桌宠。
 * 行为参考 dsh-pet-indesktop：透明悬浮、可拖动、点击回应、自言自语、才艺表演、
 * 躺平睡觉、藏到角落、记住位置与设置；动作用原项目的 VP9-alpha WebM 素材
 * （来源与授权见 public/pet/NOTICE.txt）。同一时刻只显示一层动画，避免重影。
 * 菜单里的「和深深聊天」接的是应用自带的本地 AI 模块（见 src/lib/pet-chat.ts）。
 */
import {
  Bell,
  ChevronRight,
  Code,
  Coffee,
  Dices,
  EyeOff,
  Lock,
  LockOpen,
  MessageSquare,
  Moon,
  Music2,
  Pin,
  Search,
  Smile,
  Sun,
  Ticket,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

import { PetChat } from '@/components/pet-chat';
import { usePetChat } from '@/lib/pet-chat';
import {
  planWanderLeg,
  wanderProgress,
  type WanderPlan,
} from '@/lib/pet-wander';
import { cn } from '@/lib/utils';
import { router } from '@/routes';

/** 角色身体在原素材 body_box(212,60,428,330) 里换算到 360×203 画布（640×360 等比缩小）的包围盒 */
const CHAR_LEFT = 119;
const CHAR_TOP = 34;
const CHAR_W = 122;
const CHAR_H = 152;
/** 贴边留白 */
const EDGE = 8;
/** 首页开场先播 1.5s 流光，等外壳开始进场后宠物再弹出来 */
const APPEAR_DELAY = 1900;
const STORAGE_KEY = 'nvmd.pet.v2';
/** 久坐提醒间隔：45 分钟 */
const REST_REMIND_MS = 45 * 60 * 1000;
/** 聊天面板尺寸 */
const CHAT_W = 304;
const CHAT_H = 368;

const IDLE_SRC = '/pet/idle.webm';
const DRAG_SRC = '/pet/drag.webm';
const SLEEP_SRC = '/pet/rest-sleep.webm';
const WAVE_SRC = '/pet/click-wave.webm';
const HAPPY_SRC = '/pet/click-happy.webm';
const EAT_SRC = '/pet/act-eat.webm';
const CODE_SRC = '/pet/act-code.webm';
const THINK_SRC = '/pet/act-think.webm';
const STRETCH_SRC = '/pet/act-stretch.webm';
const AVATAR_SRC = '/pet/avatar.png';

type Clip = { src: string; lines: readonly string[] };
type TalentClip = Clip & { name: string };

/** 点击回应：五段随机（对应原版 click/ 里的五段动画） */
const CLICK_ACTS: readonly Clip[] = [
  {
    src: '/pet/click-happy.webm',
    lines: ['嘿嘿～好开心！', '主人最好了！', '贴贴！', '今天也元气满满～'],
  },
  {
    src: '/pet/click-wave.webm',
    lines: ['嗨～主人！', '在的在的！', '今天也要加油哦！', '有什么吩咐吗？'],
  },
  {
    src: '/pet/click-shy.webm',
    lines: ['呀！干嘛突然戳我…', '呜…被发现了。', '别、别突然碰我啦！'],
  },
  {
    src: '/pet/click-giggle.webm',
    lines: ['哈哈哈好痒～', '咯咯咯…别挠啦！', '嘻嘻嘻～'],
  },
  {
    src: '/pet/click-pout.webm',
    lines: ['哼！不理你了。', '干嘛戳我！', '哼，我很忙的！'],
  },
];

/** 才艺 / 随机动作池：原版 random/ 与 move/ 目录里挑出来的，闲着没事或「来段才艺」随机抽 */
const TALENTS: readonly TalentClip[] = [
  {
    name: '吐泡泡',
    src: '/pet/act-bubbles.webm',
    lines: ['看，好多泡泡！', '咕噜咕噜～'],
  },
  {
    name: '悠闲哼歌',
    src: '/pet/act-hum.webm',
    lines: ['哼～哼～♪', '今天心情不错～'],
  },
  {
    name: '轻快摇摆舞',
    src: '/pet/act-dance.webm',
    lines: ['看我转圈圈！', '来跳支舞吧～'],
  },
  {
    name: '超大伸懒腰',
    src: '/pet/act-stretch.webm',
    lines: ['伸个大大的懒腰～', '啊～舒服！'],
  },
  {
    name: '被吓一跳',
    src: '/pet/act-startle.webm',
    lines: ['哇！吓我一跳！', '谁？谁叫我！'],
  },
  {
    name: '撸猫猫',
    src: '/pet/act-cat.webm',
    lines: ['猫猫借我撸一下～', '吸猫时间到！'],
  },
  {
    name: '写福字',
    src: '/pet/act-fu.webm',
    lines: ['给你写个福字，福气满满！', '福到啦～'],
  },
  {
    name: '玩魔方',
    src: '/pet/act-cube.webm',
    lines: ['别吵，我快拼好啦！', '魔方真好玩～'],
  },
  {
    name: '照镜子',
    src: '/pet/act-mirror.webm',
    lines: ['今天的我也美美的！', '镜子镜子，谁最可爱？'],
  },
  {
    name: '吹笛子',
    src: '/pet/act-flute.webm',
    lines: ['听我吹一曲～', '笛声好不好听？'],
  },
  {
    name: '小提琴演奏',
    src: '/pet/act-violin.webm',
    lines: ['来段小提琴～', '嗯～还算悠扬吧！'],
  },
  {
    name: '抽陀螺',
    src: '/pet/act-top.webm',
    lines: ['看我的陀螺转呀转！', '转起来咯！'],
  },
  {
    name: '放风筝',
    src: '/pet/act-kite.webm',
    lines: ['风筝飞高高～', '今天的风正好放风筝！'],
  },
  {
    name: '荡秋千',
    src: '/pet/act-swing.webm',
    lines: ['荡呀荡～好开心！', '推我一下嘛～'],
  },
  {
    name: '骑木马',
    src: '/pet/act-horse.webm',
    lines: ['驾！小木马快跑～', '摇呀摇～'],
  },
  {
    name: '堆雪人',
    src: '/pet/act-snowman.webm',
    lines: ['下雪啦！堆个雪人～', '给雪人戴上帽子！'],
  },
  {
    name: '蓝鲸现世',
    src: '/pet/act-whale.webm',
    lines: ['看我变成大鲸鱼！', '呜哇——蓝鲸现世！'],
  },
  {
    name: '被落叶淹没',
    src: '/pet/act-leaves.webm',
    lines: ['哎呀，被叶子埋住啦…', '秋天来啦～'],
  },
  {
    name: '打瞌睡被惊醒',
    src: '/pet/act-doze.webm',
    lines: ['呼…嗯？我没睡！', '刚才只是闭目养神…'],
  },
  {
    name: '拆礼物',
    src: '/pet/act-gift.webm',
    lines: ['礼物！是给我的吗？', '快拆开看看～'],
  },
  {
    name: '可爱宅舞',
    src: '/pet/act-otaku.webm',
    lines: ['来跳支可爱的舞～', '宅舞时间到！'],
  },
  {
    name: '深度思考碎碎念',
    src: '/pet/act-think.webm',
    lines: ['让我想想…', '嗯……这个问题有点意思。'],
  },
  {
    name: '忙碌点按',
    src: '/pet/act-busy.webm',
    lines: ['正在努力干活中！', '哒哒哒，敲敲敲～'],
  },
  {
    name: '雀跃庆祝',
    src: '/pet/act-cheer.webm',
    lines: ['耶！成功啦！', '太棒啦～击掌！'],
  },
  {
    name: '原地踱步张望',
    src: '/pet/act-daze.webm',
    lines: ['主人去哪儿了…', '东看看西看看～'],
  },
  {
    name: '东张西望',
    src: '/pet/turn-look.webm',
    lines: ['咦，主人呢？', '东张西望～'],
  },
  {
    name: '左转奔跑',
    src: '/pet/move-run.webm',
    lines: ['冲呀——！', '跑两步活动一下！'],
  },
  {
    name: '三球抛接',
    src: '/pet/act-juggle.webm',
    lines: ['看我会抛球！一、二、三～', '别眨眼睛哦！'],
  },
  {
    name: '下五子棋',
    src: '/pet/act-gomoku.webm',
    lines: ['五子棋来一局？', '嘿嘿，我已经连成三颗啦。'],
  },
  {
    name: '中秋赏月吃月饼',
    src: '/pet/act-mooncake.webm',
    lines: ['月饼圆圆的，月亮也圆圆的～', '中秋快乐呀！'],
  },
  {
    name: '优雅女仆舞',
    src: '/pet/act-maid-dance.webm',
    lines: ['女仆的本职就是优雅～', '为您献上一支舞。'],
  },
  {
    name: '偷吃零食被抓住',
    src: '/pet/act-snack-caught.webm',
    lines: ['啊…被发现了！就吃一口嘛…', '我、我只是闻一闻！'],
  },
  {
    name: '凭空生花',
    src: '/pet/act-bloom.webm',
    lines: ['看，变出一朵花～', '送你一朵小花花！'],
  },
  {
    name: '动物环绕',
    src: '/pet/act-animals.webm',
    lines: ['小动物们都来找我玩啦！', '好热闹呀～'],
  },
  {
    name: '原地小憩沉眠',
    src: '/pet/act-powernap.webm',
    lines: ['嘘…我眯一小会儿…', '呼…呼…（沉眠中）'],
  },
  {
    name: '敲敲桌面',
    src: '/pet/act-tap.webm',
    lines: ['哒哒哒，敲敲桌面～', '主人，看我敲节奏！'],
  },
  {
    name: '跳跃抓碎',
    src: '/pet/act-smash.webm',
    lines: ['跳起来，抓住你！', '嘿呀！'],
  },
  {
    name: '玩玩具汽车',
    src: '/pet/act-toycar.webm',
    lines: ['嘀嘀——小汽车出发！', '陪我玩会儿小车嘛～'],
  },
  {
    name: '重力下蹲压缩',
    src: '/pet/act-squish.webm',
    lines: ['呜…被压扁了…', '变、变矮了？！'],
  },
  {
    name: '变鸽子',
    src: '/pet/act-dove.webm',
    lines: ['咕咕——变出一只鸽子！', '鸽子飞走啦～'],
  },
  {
    name: '吃 Token',
    src: '/pet/act-token.webm',
    lines: ['Token 也能吃吗…嚼嚼…', '啊呜！吃掉你的 token！'],
  },
  {
    name: '吃冰淇淋',
    src: '/pet/act-icecream.webm',
    lines: ['冰淇淋好甜！…哎呀，化掉了。', '快吃，不然要化啦！'],
  },
  {
    name: '吃午餐',
    src: '/pet/act-lunch.webm',
    lines: ['午餐时间到啦～', '啊呜，开饭咯！'],
  },
  {
    name: '吃大闸蟹',
    src: '/pet/act-crab.webm',
    lines: ['大闸蟹！我来啦～', '蟹黄好香呀。'],
  },
  {
    name: '吃年糕',
    src: '/pet/act-niangao.webm',
    lines: ['年糕糯糯的真好吃～', '嚼嚼…好黏呀。'],
  },
  {
    name: '吃早餐',
    src: '/pet/act-breakfast.webm',
    lines: ['早餐要吃好好哦！', '主人，今天吃早餐了吗？'],
  },
  {
    name: '吃晚餐',
    src: '/pet/act-dinner.webm',
    lines: ['晚餐丰盛！开动！', '吃完这顿再加班吧～'],
  },
  {
    name: '吃汤圆',
    src: '/pet/act-tangyuan.webm',
    lines: ['汤圆圆滚滚，甜甜的～', '热乎乎的汤圆来啦！'],
  },
  {
    name: '吃白米饭',
    src: '/pet/act-rice.webm',
    lines: ['白米饭也香香的！', '啊呜啊呜～'],
  },
  {
    name: '吃粽子',
    src: '/pet/act-zongzi.webm',
    lines: ['粽子？我最喜欢啦！', '剥粽子咯～'],
  },
  {
    name: '喝腊八粥',
    src: '/pet/act-porridge.webm',
    lines: ['腊八粥暖暖的～', '喝完这一碗就不冷啦。'],
  },
  {
    name: '吃西瓜',
    src: '/pet/act-watermelon.webm',
    lines: ['西瓜！夏天最棒了～', '啊呜…真甜！'],
  },
  {
    name: '吃重阳糕',
    src: '/pet/act-cake.webm',
    lines: ['重阳糕！软软甜甜～', '偷偷再吃一块。'],
  },
  {
    name: '吃长寿面',
    src: '/pet/act-noodles.webm',
    lines: ['吸溜——长寿面！', '长长的一根别咬断哦～'],
  },
  {
    name: '吃青团',
    src: '/pet/act-qingtuan.webm',
    lines: ['青团绿油油的，好吃！', '春天的味道～'],
  },
  {
    name: '吃饺子',
    src: '/pet/act-dumpling.webm',
    lines: ['饺子来咯！吃到一个硬币！', '啊呜，真香～'],
  },
  {
    name: '吹气球',
    src: '/pet/act-balloon.webm',
    lines: ['呼——吹大一点！', '要爆了要爆了！'],
  },
  {
    name: '哈欠连天',
    src: '/pet/act-yawn.webm',
    lines: ['哈啊——好困哦…', '一个哈欠接着一个…'],
  },
  {
    name: '大口吃零食',
    src: '/pet/act-munch.webm',
    lines: ['咔嚓咔嚓，零食最好吃！', '谁也别和我抢！'],
  },
  {
    name: '女仆屈膝礼',
    src: '/pet/act-curtsy.webm',
    lines: ['欢迎回来，主人～', '深深给您行礼啦。'],
  },
  {
    name: '原地旋转展示',
    src: '/pet/act-spin.webm',
    lines: ['转一圈给你看～', '360 度展示！'],
  },
  {
    name: '垂头叹气冒汗',
    src: '/pet/act-sigh.webm',
    lines: ['唉…这个 bug 好难…', '写不完根本写不完…'],
  },
  {
    name: '思考冒泡',
    src: '/pet/act-ponder.webm',
    lines: ['嗯…容我想想…', '脑袋里冒泡泡了。'],
  },
  {
    name: '清点归档',
    src: '/pet/act-archive.webm',
    lines: ['我数一数…一、二、三…', '整理归档中，别乱哦～'],
  },
  {
    name: '扑克魔术',
    src: '/pet/act-poker.webm',
    lines: ['来，看这张牌——', '猜猜是哪张？'],
  },
  {
    name: '插茱萸赏菊',
    src: '/pet/act-zhuyu.webm',
    lines: ['重阳插茱萸，赏菊花～', '秋高气爽呀。'],
  },
  {
    name: '摇扇纳凉',
    src: '/pet/act-fan.webm',
    lines: ['扇一扇，凉快多啦～', '好热呀，摇摇扇子。'],
  },
  {
    name: '收红包',
    src: '/pet/act-redpacket.webm',
    lines: ['哇！红包！谢谢主人！', '里面有多少呢…嘿嘿。'],
  },
  {
    name: '放孔明灯',
    src: '/pet/act-skylantern.webm',
    lines: ['孔明灯飞高高，许个愿～', '愿望一定实现哦。'],
  },
  {
    name: '放河灯',
    src: '/pet/act-riverlamp.webm',
    lines: ['河灯慢慢漂远啦…', '许个心愿送出去。'],
  },
  {
    name: '放烟花',
    src: '/pet/act-fireworks.webm',
    lines: ['看！烟花！好漂亮～', '砰——啪！真好看！'],
  },
  {
    name: '换装试色',
    src: '/pet/act-dressup.webm',
    lines: ['换件衣服试试看～', '这件颜色适合我吗？'],
  },
  {
    name: '是啊吃什么',
    src: '/pet/act-what2eat.webm',
    lines: ['是啊，吃什么…', '主人这是世纪难题啊！'],
  },
  {
    name: '晨间刷牙',
    src: '/pet/act-brush.webm',
    lines: ['早晨刷牙，牙齿白白～', '刷刷刷，好清爽！'],
  },
  {
    name: '涮火锅',
    src: '/pet/act-hotpot.webm',
    lines: ['火锅！毛肚涮七上八下～', '好烫好烫但是好好吃！'],
  },
  {
    name: '玩水枪',
    src: '/pet/act-squirtgun.webm',
    lines: ['滋——看我的水枪！', '嘿嘿，别跑呀！'],
  },
  {
    name: '玩游戏气急败坏',
    src: '/pet/act-ragequit.webm',
    lines: ['气死我了！再来一局！', '这游戏肯定有 bug！'],
  },
  {
    name: '鲸鱼尾巴拍地',
    src: '/pet/act-tail.webm',
    lines: ['看我的鲸鱼尾巴！拍！', '啪！地面震一震～'],
  },
  {
    name: '发呆碎碎念',
    src: '/pet/act-mutter-daze.webm',
    lines: ['发会儿呆…碎碎念…', '嗯…今天的云是什么形状…'],
  },
  {
    name: '对屏碎碎念',
    src: '/pet/act-mutter-screen.webm',
    lines: ['盯着屏幕碎碎念…', '主人怎么还不理我呀…'],
  },
  {
    name: '擦桌碎碎念',
    src: '/pet/act-mutter-wipe.webm',
    lines: ['擦擦桌子，一边碎碎念…', '嗯…这里也擦擦…'],
  },
  {
    name: '穿针乞巧',
    src: '/pet/act-needle.webm',
    lines: ['穿针乞巧，看我穿过去！', '针眼有点小呢…'],
  },
  {
    name: '舞狮头',
    src: '/pet/act-liondance.webm',
    lines: ['咚咚锵！舞狮头！', '新年大吉，吉祥如意～'],
  },
  {
    name: '萌化小幽灵',
    src: '/pet/act-ghost.webm',
    lines: ['呜——我是小幽灵，吓不到你吧？', '不给糖就捣蛋哦～'],
  },
  {
    name: '头顶开花',
    src: '/pet/act-blossom.webm',
    lines: ['头顶开花，蝴蝶蜜蜂都来了～', '花开了呀！'],
  },
  {
    name: '装点圣诞树',
    src: '/pet/act-xmas.webm',
    lines: ['圣诞快乐！我来装饰圣诞树～', '挂上星星就完成啦！'],
  },
  {
    name: '讨糖南瓜灯',
    src: '/pet/act-halloween.webm',
    lines: ['万圣节讨糖！南瓜灯亮啦～', '不给糖，就捣蛋！'],
  },
  {
    name: '踢毽子',
    src: '/pet/act-shuttlecock.webm',
    lines: ['踢毽子，一、二、三下！', '看我的脚法！'],
  },
  {
    name: '轻快记录',
    src: '/pet/act-jot.webm',
    lines: ['记下啦，轻快记录！', '好记性不如烂笔头～'],
  },
];

/** 子菜单按拼音排序，89 项也能快速找 */
const TALENT_MENU: readonly TalentClip[] = [...TALENTS].sort((a, b) =>
  a.name.localeCompare(b.name, 'zh-Hans-CN'),
);

/** 自动散步：两段走完歇一会儿再换方位接着走（访客一来就停） */
const WANDER_PAUSE_MIN = 1300;
const WANDER_PAUSE_MAX = 3600;

const WAKE_LINES = ['唔…醒了醒了！', '再睡五分钟…好吧醒了。', '嗯？吃饭了吗？'];

const FEED_LINES = ['啊呜～谢谢主人！', '糖葫芦真甜～', '好吃！'];

const CODE_LINES = [
  '开始干活啦！',
  '写代码中，请勿打扰～',
  '今天的 bug 也要乖乖投降！',
];

const THINK_LINES = [
  '唔…让我想想～',
  '稍等，我翻翻小本本…',
  '嗯…这个问题，我想一想～',
];

const REST_LINES = [
  '主人，起来活动一下肩颈吧～',
  '坐太久啦，站起来喝口水歇一会儿！',
  '眼睛也累了吧？看看远处放松一下～',
];

const IDLE_LINES = [
  '今天也要摸鱼哦～',
  '主人，喝口水吧！',
  '写累了就看看我吧。',
  '咕噜咕噜～',
  '要不要休息一下？',
  '再忙也要记得吃饭呀。',
  '偷偷告诉你：摸鱼有益身心健康。',
  '你专注的样子，我有在看哦。',
  '累了就揉揉肩吧～',
  '我陪你一起发呆。',
  '要不要摸摸我的头？',
  '别忘了保存哦！',
  '今天的你也很棒！',
  '嗯？刚才是不是有人叫我。',
  '鱼鱼我呀，最喜欢主人了。',
];

/** 求签：短句签文，抽到哪条都保持好心情 */
const FORTUNES = [
  '上上签 · 鲸跃于渊：今天写码如有神，bug 一触即溃。',
  '上签 · 顺风顺水：想做的事都会顺利，记得多喝水。',
  '上签 · 摸鱼有成：偷的懒都会变成明天的灵感。',
  '上签 · 灵感如泉：随手记下的念头，将来能派上用场。',
  '中签 · 静待花开：等一等的答案，往往比催出来的好。',
  '中签 · 稳中求进：别急，先跑一遍测试。',
  '中签 · 云开见月：纠结的事，睡一觉再说。',
  '中签 · 循序渐进：一次只改一个变量，你会赢。',
  '小吉 · 知足常乐：今天的咖啡会格外好喝。',
  '小吉 · 贵人相助：会有人夸你的代码写得清楚。',
  '小吉 · 心宽体胖：晚饭加点菜，深深说的。',
  '上上签 · 财源滚滚：红包或好消息正在路上。',
];

type Pos = { x: number; y: number };

/** 一次自动散步：照动画的 stride / curve 位移，走到终点自动停下 */
type Wander = WanderPlan & { key: number; startedAt: number };

type Saved = {
  x?: unknown;
  y?: unknown;
  hidden?: unknown;
  locked?: unknown;
  nap?: unknown;
  sound?: unknown;
  pats?: unknown;
  remind?: unknown;
};

/** 记住上一条，避免连续两次说同一句 */
const lastPick = new Map<string, number>();
function pick(key: string, lines: readonly string[]) {
  let index = Math.floor(Math.random() * lines.length);
  if (lines.length > 1 && index === lastPick.get(key)) {
    index = (index + 1) % lines.length;
  }
  lastPick.set(key, index);
  return lines[index];
}

let lastClickAct = -1;
function pickClickAct(): Clip {
  let index = Math.floor(Math.random() * CLICK_ACTS.length);
  if (index === lastClickAct) index = (index + 1) % CLICK_ACTS.length;
  lastClickAct = index;
  return CLICK_ACTS[index];
}

let lastTalent = -1;
function pickTalent(): TalentClip {
  let index = Math.floor(Math.random() * TALENTS.length);
  if (index === lastTalent) index = (index + 1) % TALENTS.length;
  lastTalent = index;
  return TALENTS[index];
}

/** 按当前时段挑一句开场问候 */
function pickGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 11) {
    return pick('greet-am', [
      '早上好，主人！今天也要元气满满～',
      '早安～今天有什么安排呀？',
      '早上好！深深已经准备好啦。',
    ]);
  }
  if (hour >= 11 && hour < 14) {
    return pick('greet-noon', [
      '中午好～记得好好吃饭哦！',
      '中午啦，主人吃了吗？',
      '午安～吃完眯一会儿吧。',
    ]);
  }
  if (hour >= 14 && hour < 18) {
    return pick('greet-pm', [
      '下午好，主人～要喝口水吗？',
      '下午好！再坚持一下就能收工啦。',
      '下午好～深深陪你一起加油。',
    ]);
  }
  if (hour >= 18 && hour < 23) {
    return pick('greet-eve', [
      '晚上好，主人～今天辛苦啦！',
      '晚上好！忙完就早点休息哦。',
      '晚上好～要我陪你待一会儿吗？',
    ]);
  }
  return pick('greet-late', [
    '这么晚还没睡呀，主人…',
    '夜深了，记得早点休息哦。',
    '嘘——小声点，别吵醒月亮。',
  ]);
}

/** 气泡里放不下长文：压成一行并截断 */
function shorten(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

const isNum = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function loadSaved(): Saved {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const data: unknown = JSON.parse(raw);
    return data && typeof data === 'object' ? (data as Saved) : {};
  } catch {
    return {};
  }
}

/** 夹住的是角色身体盒而不是整块视频画布：拖到屏幕边时透明留白可以出屏 */
function clampPos(x: number, y: number): Pos {
  const minX = EDGE - CHAR_LEFT;
  const minY = EDGE - CHAR_TOP;
  const maxX = Math.max(minX, window.innerWidth - CHAR_LEFT - CHAR_W - EDGE);
  const maxY = Math.max(minY, window.innerHeight - CHAR_TOP - CHAR_H - EDGE);
  return {
    x: Math.min(Math.max(x, minX), maxX),
    y: Math.min(Math.max(y, minY), maxY),
  };
}

/** 默认蹲在右下角，避开底部 dock 与终端按钮 */
function restPos(): Pos {
  return clampPos(
    window.innerWidth - CHAR_LEFT - CHAR_W - 30,
    window.innerHeight - CHAR_TOP - CHAR_H - 104,
  );
}

export function DesktopPet() {
  const savedRef = useRef<Saved | null>(null);
  if (savedRef.current === null) savedRef.current = loadSaved();
  const saved = savedRef.current;

  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(() => saved.hidden === true);
  const [locked, setLocked] = useState(() => saved.locked === true);
  const [nap, setNap] = useState(() => saved.nap === true);
  const [sound, setSound] = useState(() => saved.sound !== false);
  const [remind, setRemind] = useState(() => saved.remind !== false);
  const [pats, setPats] = useState(() =>
    isNum(saved.pats) && saved.pats > 0 ? Math.floor(saved.pats) : 0,
  );
  const [pos, setPos] = useState<Pos>(() => {
    const { x, y } = saved;
    return isNum(x) && isNum(y) ? clampPos(x, y) : restPos();
  });

  const posRef = useRef(pos);
  const moveTo = useCallback((next: Pos) => {
    posRef.current = next;
    setPos(next);
  }, []);

  /** 视口尺寸：缩放窗口时要重算贴边气泡的对齐方向与聊天面板位置 */
  const [viewport, setViewport] = useState(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
  }));

  const [dragging, setDragging] = useState(false);
  /** 一次性动作（点击回应 / 才艺 / 喂食等），播完自动回到待机 */
  const [action, setAction] = useState<{ src: string; key: number } | null>(
    null,
  );
  /** 正在自动散步时非空（与 action 共用动作层，优先级低于 action） */
  const [wander, setWander] = useState<Wander | null>(null);
  const actionVideoRef = useRef<HTMLVideoElement>(null);
  const idleVideoRef = useRef<HTMLVideoElement>(null);

  const [bubble, setBubble] = useState<{ id: number; text: string } | null>(
    null,
  );
  const bubbleRef = useRef(bubble);
  bubbleRef.current = bubble;
  const bubbleTimer = useRef<number | undefined>(undefined);

  const [menu, setMenu] = useState<Pos | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  /** 「来段才艺」二级菜单（fixed 定位，独立于主菜单的滚动容器） */
  const [submenu, setSubmenu] = useState<Pos | null>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  /** 才艺子菜单的搜索词 */
  const [talentQuery, setTalentQuery] = useState('');
  const closeMenu = useCallback(() => {
    setMenu(null);
    setSubmenu(null);
    setTalentQuery('');
  }, []);

  /** 从菜单项旁边展开才艺子菜单：右侧放不下就先往左放，最终再由 layoutEffect 夹回视口 */
  const openTalentMenu = useCallback((anchor: HTMLElement) => {
    const rect = anchor.getBoundingClientRect();
    const width = 152;
    const gap = 6;
    const right = rect.right + gap;
    const left =
      right + width > window.innerWidth - EDGE
        ? rect.left - width - gap
        : right;
    setSubmenu({ x: Math.max(left, EDGE), y: Math.max(rect.top - 6, EDGE) });
  }, []);

  /** AI 聊天面板是否展开 */
  const [chatOpen, setChatOpen] = useState(false);

  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  const busyRef = useRef(false);
  busyRef.current = Boolean(
    menu || action || wander || dragging || nap || chatOpen,
  );

  // 等首页流光播完再进场
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), APPEAR_DELAY);
    return () => window.clearTimeout(timer);
  }, []);

  // 落盘（防抖：拖动时位置每帧都在变，停手再写）
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ ...pos, hidden, locked, nap, sound, pats, remind }),
        );
      } catch {
        // 存储不可用就不记，不影响互动
      }
    }, 160);
    return () => window.clearTimeout(timer);
  }, [pos, hidden, locked, nap, sound, pats, remind]);

  // 窗口尺寸变化时把角色夹回可见区域
  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      const next = clampPos(posRef.current.x, posRef.current.y);
      if (next.x !== posRef.current.x || next.y !== posRef.current.y) {
        moveTo(next);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [moveTo]);

  const say = useCallback((text: string, duration = 2800) => {
    window.clearTimeout(bubbleTimer.current);
    setBubble({ id: Date.now() + Math.random(), text });
    bubbleTimer.current = window.setTimeout(() => setBubble(null), duration);
  }, []);

  const playClip = useCallback((src: string) => {
    setWander(null);
    setAction({ src, key: Date.now() + Math.random() });
  }, []);

  /** 动作层播完 / 出错：动作与散步一起收尾，回到待机 */
  const endLayer = useCallback(() => {
    setAction(null);
    setWander(null);
  }, []);

  /**
   * 从当前位置随机朝八个方位走一步（原版 move/ 三段素材：漂浮 90px/圈、螃蟹 220px/圈、奔跑 240px/圈）。
   * 位移严格按素材 stride 与逐帧曲线走，脚步和距离对得上；返回是否成功起步。
   */
  const startWander = useCallback(() => {
    const cur = posRef.current;
    const minX = EDGE - CHAR_LEFT;
    const bounds = {
      minX,
      maxX: Math.max(minX, window.innerWidth - CHAR_LEFT - CHAR_W - EDGE),
      minY: EDGE - CHAR_TOP,
      maxY: Math.max(
        EDGE - CHAR_TOP,
        window.innerHeight - CHAR_TOP - CHAR_H - EDGE,
      ),
    };
    const plan = planWanderLeg(cur, bounds);
    if (!plan) return false;
    setAction(null);
    setWander({
      ...plan,
      key: Date.now() + Math.random(),
      startedAt: performance.now(),
    });
    return true;
  }, []);

  /** 原版点击音效（public/pet/click.wav），失败就静音不打断互动 */
  const clickSound = useCallback(() => {
    if (!sound) return;
    try {
      const audio = new Audio('/pet/click.wav');
      audio.volume = 0.55;
      void audio.play().catch(() => undefined);
    } catch {
      // 音频不可用就跳过
    }
  }, [sound]);

  // 本地 AI 聊天：复用应用自带的本地模型模块
  const chat = usePetChat({
    onRequestStart: () => {
      if (nap) setNap(false);
      setAction(null);
      playClip(THINK_SRC);
      say(pick('think', THINK_LINES), 5200);
    },
    onReply: (text, aborted) => {
      if (aborted) {
        say('好，先说到这里～', 2400);
        return;
      }
      playClip(HAPPY_SRC);
      say(shorten(text, 64), 6800);
    },
    onError: (message) => {
      say(`唔…${shorten(message, 26)}`, 4800);
    },
  });

  useEffect(
    () => () => {
      window.clearTimeout(bubbleTimer.current);
    },
    [],
  );

  // 动作层：播完（或超时 / 出错）回到待机
  const layerKey = action
    ? `act:${action.key}:${action.src}`
    : wander
      ? `wander:${wander.key}:${wander.src}`
      : dragging && !locked
        ? 'drag'
        : nap
          ? 'sleep'
          : '';
  const layerSrc = action
    ? action.src
    : wander
      ? wander.src
      : dragging && !locked
        ? DRAG_SRC
        : nap
          ? SLEEP_SRC
          : null;
  // 散步多圈时让视频跟着循环；普通动作只播一遍
  const layerLoop = action
    ? false
    : wander
      ? wander.loops > 1
      : layerKey !== '';
  const idleHidden = layerSrc !== null;

  // 同一时刻只画一层：动作层出现时暂停并隐藏待机视频，彻底避免两层叠加成重影
  useEffect(() => {
    const video = idleVideoRef.current;
    if (!video) return;
    if (idleHidden) {
      video.pause();
    } else {
      void video.play().catch(() => undefined);
    }
  }, [idleHidden]);

  useEffect(() => {
    if (!layerKey) return;
    const video = actionVideoRef.current;
    if (!video) return;
    void video.play().catch(() => undefined);
  }, [layerKey]);

  useEffect(() => {
    if (!action) return;
    const timer = window.setTimeout(() => {
      setAction((current) =>
        current && current.key === action.key ? null : current,
      );
    }, 10800);
    return () => window.clearTimeout(timer);
  }, [action]);

  // 散步位移：跟着动画的逐帧曲线走（静帧不动、动帧同步平移），走完一圈/几圈就到终点
  useEffect(() => {
    if (!wander) return;
    let raf = 0;
    const tick = () => {
      const elapsed = (performance.now() - wander.startedAt) / 1000;
      const p = wanderProgress(wander.clip, wander.loops, elapsed);
      moveTo(
        clampPos(
          wander.fromX + (wander.toX - wander.fromX) * p,
          wander.fromY + (wander.toY - wander.fromY) * p,
        ),
      );
      if (elapsed < wander.duration) {
        raf = requestAnimationFrame(tick);
      } else {
        setWander(null);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [wander, moveTo]);

  // 进场后按当前时段打个招呼
  useEffect(() => {
    if (!ready) return;
    if (hiddenRef.current) return;
    playClip(WAVE_SRC);
    say(pickGreeting(), 3400);
  }, [ready, playClip, say]);

  // 没人理的时候自己嘀咕两句，偶尔来段才艺
  useEffect(() => {
    if (!ready || hidden || nap) return;
    let timer = 0;
    const schedule = () => {
      timer = window.setTimeout(
        () => {
          // 拖动中 dragging 已计入 busyRef，这里只需避开气泡与菜单
          if (!document.hidden && !busyRef.current && !bubbleRef.current) {
            if (Math.random() < 0.55) {
              const talent = pickTalent();
              playClip(talent.src);
              say(pick(talent.src, talent.lines), 3600);
            } else {
              say(pick('idle', IDLE_LINES), 3800);
            }
          }
          schedule();
        },
        26000 + Math.random() * 26000,
      );
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [ready, hidden, nap, playClip, say]);

  // 没人理的时候自己一段接一段地走：走完歇 1~4 秒，再换个方位继续
  useEffect(() => {
    if (!ready || hidden || nap || locked || chatOpen || wander) return;
    let timer = 0;
    const schedule = (delay: number) => {
      timer = window.setTimeout(() => {
        if (document.hidden || busyRef.current) {
          // 正在干别的（动作 / 拖动 / 菜单）或被最小化：稍后再看
          schedule(900);
          return;
        }
        if (!startWander()) schedule(1600);
      }, delay);
    };
    schedule(
      WANDER_PAUSE_MIN + Math.random() * (WANDER_PAUSE_MAX - WANDER_PAUSE_MIN),
    );
    return () => window.clearTimeout(timer);
  }, [ready, hidden, nap, locked, chatOpen, wander, startWander]);

  // 久坐提醒：每 45 分钟伸个懒腰催主人活动一下
  useEffect(() => {
    if (!ready || hidden || !remind) return;
    const timer = window.setInterval(() => {
      if (document.hidden || busyRef.current || nap) return;
      playClip(STRETCH_SRC);
      say(pick('rest', REST_LINES), 6400);
    }, REST_REMIND_MS);
    return () => window.clearInterval(timer);
  }, [ready, hidden, remind, nap, playClip, say]);

  // 右键菜单贴着光标弹出，并夹在视口内
  useLayoutEffect(() => {
    if (!menu) return;
    const el = menuRef.current;
    if (!el) return;
    // 用 offset 尺寸而不是 getBoundingClientRect：菜单出场带 scale 动画，rect 会偏小
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    const nx = Math.min(
      Math.max(menu.x, EDGE),
      Math.max(EDGE, window.innerWidth - width - EDGE),
    );
    const ny = Math.min(
      Math.max(menu.y, EDGE),
      Math.max(EDGE, window.innerHeight - height - EDGE),
    );
    if (nx !== menu.x || ny !== menu.y) setMenu({ x: nx, y: ny });
  }, [menu]);

  // 才艺子菜单：右侧放不下已翻到左侧，这里再把它夹进视口（含高度）
  useLayoutEffect(() => {
    if (!submenu) return;
    const el = submenuRef.current;
    if (!el) return;
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    const nx = Math.min(
      Math.max(submenu.x, EDGE),
      Math.max(EDGE, window.innerWidth - width - EDGE),
    );
    const ny = Math.min(
      Math.max(submenu.y, EDGE),
      Math.max(EDGE, window.innerHeight - height - EDGE),
    );
    if (nx !== submenu.x || ny !== submenu.y) setSubmenu({ x: nx, y: ny });
  }, [submenu]);

  // 点外面 / Esc / 失焦时收起菜单
  useEffect(() => {
    if (!menu) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        menuRef.current?.contains(target) ||
        submenuRef.current?.contains(target)
      ) {
        return;
      }
      setMenu(null);
      setSubmenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenu(null);
        setSubmenu(null);
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('blur', closeMenu);
    window.addEventListener('resize', closeMenu);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', closeMenu);
      window.removeEventListener('resize', closeMenu);
    };
  }, [menu, closeMenu]);

  // 聊天面板：Esc 关闭
  useEffect(() => {
    if (!chatOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !menu) setChatOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [chatOpen, menu]);

  // ── 互动 ──────────────────────────────────────────────────────

  const pat = useCallback(() => {
    if (nap) {
      setNap(false);
      clickSound();
      playClip('/pet/click-shy.webm');
      say(pick('wake', WAKE_LINES), 3000);
      return;
    }
    setPats((count) => count + 1);
    const clip = pickClickAct();
    clickSound();
    playClip(clip.src);
    say(pick(clip.src, clip.lines), 3200);
  }, [nap, clickSound, playClip, say]);

  const speak = useCallback(() => {
    if (nap) setNap(false);
    clickSound();
    say(pick('idle', IDLE_LINES), 3600);
  }, [nap, clickSound, say]);

  const feed = useCallback(() => {
    if (nap) setNap(false);
    setPats((count) => count + 1);
    clickSound();
    playClip(EAT_SRC);
    say(pick(EAT_SRC, FEED_LINES), 3200);
  }, [nap, clickSound, playClip, say]);

  const code = useCallback(() => {
    if (nap) setNap(false);
    clickSound();
    playClip(CODE_SRC);
    say(pick(CODE_SRC, CODE_LINES), 3400);
  }, [nap, clickSound, playClip, say]);

  const talent = useCallback(() => {
    if (nap) setNap(false);
    const clip = pickTalent();
    clickSound();
    playClip(clip.src);
    say(pick(clip.src, clip.lines), 3600);
  }, [nap, clickSound, playClip, say]);

  const playTalent = useCallback(
    (clip: TalentClip) => {
      if (nap) setNap(false);
      clickSound();
      playClip(clip.src);
      say(pick(clip.src, clip.lines), 3600);
    },
    [nap, clickSound, playClip, say],
  );

  const fortune = useCallback(() => {
    if (nap) setNap(false);
    clickSound();
    playClip('/pet/act-hum.webm');
    say(pick('fortune', FORTUNES), 6400);
  }, [nap, clickSound, playClip, say]);

  const openChat = useCallback(() => {
    closeMenu();
    setWander(null);
    setChatOpen(true);
  }, [closeMenu]);

  const toggleNap = useCallback(() => {
    closeMenu();
    setAction(null);
    setWander(null);
    if (nap) {
      setNap(false);
      clickSound();
      playClip('/pet/click-shy.webm');
      say(pick('wake', WAKE_LINES), 3000);
    } else {
      setNap(true);
      say('躺平了～有事再叫我', 2600);
    }
  }, [nap, closeMenu, clickSound, playClip, say]);

  const toggleLock = useCallback(() => {
    closeMenu();
    const next = !locked;
    setLocked(next);
    if (next) setWander(null);
    say(next ? '位置锁好啦，拖不动咯～' : '又可以拖着我走啦～', 2200);
  }, [locked, closeMenu, say]);

  const toggleRemind = useCallback(() => {
    closeMenu();
    const next = !remind;
    setRemind(next);
    say(next ? '好呀，坐太久我会叫你起来走走～' : '那就不打扰你专注啦～', 2400);
  }, [remind, closeMenu, say]);

  const resetPos = useCallback(() => {
    closeMenu();
    setWander(null);
    setAction(null);
    moveTo(restPos());
    say('回到老地方啦～', 2400);
  }, [closeMenu, moveTo, say]);

  const hidePet = useCallback(() => {
    closeMenu();
    setChatOpen(false);
    setHidden(true);
    setBubble(null);
    setAction(null);
    setWander(null);
    setDragging(false);
  }, [closeMenu]);

  const showPet = useCallback(() => {
    setHidden(false);
    clickSound();
    playClip(WAVE_SRC);
    say('我回来啦～', 2800);
  }, [clickSound, playClip, say]);

  // ── 拖动 + 点击 ───────────────────────────────────────────────

  type Drag = {
    id: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
    el: HTMLDivElement;
  };
  const dragRef = useRef<Drag | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (menu) setMenu(null);
    // 用户一碰就停下脚步；点击 / 拖动后续会接管动作层
    setWander(null);
    event.preventDefault();
    const el = event.currentTarget;
    try {
      el.setPointerCapture(event.pointerId);
    } catch {
      // 某些合成事件没有可捕获的指针，退化为普通拖动
    }
    dragRef.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: posRef.current.x,
      originY: posRef.current.y,
      moved: false,
      el,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved) {
      // 位移超过 4px 才算拖动，否则松手仍是「点一下」
      if (Math.hypot(dx, dy) <= 4) return;
      drag.moved = true;
      setBubble(null);
      if (!locked) {
        setAction(null);
        setDragging(true);
      }
    }
    if (locked) return;
    moveTo(clampPos(drag.originX + dx, drag.originY + dy));
  };

  const finishDrag = (
    event: ReactPointerEvent<HTMLDivElement>,
    allowPat: boolean,
  ) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    dragRef.current = null;
    try {
      if (drag.el.hasPointerCapture(event.pointerId)) {
        drag.el.releasePointerCapture(event.pointerId);
      }
    } catch {
      // 指针已经没了，无需处理
    }
    setDragging(false);
    if (drag.moved) return;
    if (allowPat) pat();
  };

  const onContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setWander(null);
    setBubble(null);
    setMenu({ x: event.clientX, y: event.clientY });
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      pat();
    } else if (
      event.key === 'ContextMenu' ||
      (event.shiftKey && event.key === 'F10')
    ) {
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      setMenu({ x: rect.left + rect.width / 2, y: rect.top + 28 });
    }
  };

  // 把文件拖到桌宠身上：模拟吃掉（原版彩蛋，不读取也不删除文件）
  const onDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const onDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    if (nap) setNap(false);
    setAction(null);
    setBubble(null);
    clickSound();
    playClip(EAT_SRC);
    say(`「${shorten(file.name, 14)}」看起来很好吃～`, 4200);
  };

  if (!ready) return <div className='nvmd-pet-layer' />;

  const width = viewport.w;
  const height = viewport.h;
  const talentFilter = talentQuery.trim().toLowerCase();
  const shownTalents = TALENT_MENU.filter(
    (item) => !talentFilter || item.name.toLowerCase().includes(talentFilter),
  );
  const charLeft = pos.x + CHAR_LEFT;
  const charRight = charLeft + CHAR_W;
  const side =
    charLeft < 190 ? 'left' : charRight > width - 190 ? 'right' : undefined;
  const flip = pos.y + CHAR_TOP < 84;

  // 聊天面板：优先贴在桌宠头顶上方，上方放不下就落到脚下，水平夹在视口内
  const chatHeight = Math.min(CHAT_H, Math.max(220, height - 24));
  const chatAbove = pos.y + CHAR_TOP - 16 - chatHeight;
  const chatTop =
    chatAbove >= EDGE
      ? chatAbove
      : Math.min(
          pos.y + CHAR_TOP + CHAR_H + 16,
          Math.max(EDGE, height - chatHeight - EDGE),
        );
  const chatLeft = Math.min(
    Math.max(pos.x + CHAR_LEFT + CHAR_W / 2 - CHAT_W / 2, EDGE),
    Math.max(EDGE, width - CHAT_W - EDGE),
  );
  const chatStyle: CSSProperties = {
    left: chatLeft,
    top: chatTop,
    width: CHAT_W,
    height: chatHeight,
  };

  return (
    <div className='nvmd-pet-layer'>
      {hidden ? (
        <button
          type='button'
          className='nvmd-pet-tab'
          title='把深深叫回来'
          onClick={showPet}
        >
          <img
            className='nvmd-pet-tab-face'
            src={AVATAR_SRC}
            alt=''
            draggable={false}
          />
          深深
        </button>
      ) : (
        <>
          <div
            className={cn('nvmd-pet-anchor', dragging && 'is-drag')}
            style={
              {
                transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
              } as CSSProperties
            }
          >
            <div
              className={cn(
                'nvmd-pet',
                dragging && 'is-drag',
                locked && 'is-locked',
              )}
              data-side={side}
              data-flip={flip ? 'true' : undefined}
              data-layer={idleHidden ? 'true' : undefined}
            >
              {bubble ? (
                <div className='nvmd-pet-bubble-slot'>
                  <div
                    key={bubble.id}
                    className='nvmd-pet-bubble'
                    role='status'
                  >
                    <div className='nvmd-pet-bubble-card'>{bubble.text}</div>
                    <i className='nvmd-pet-bubble-tail' aria-hidden='true' />
                  </div>
                </div>
              ) : null}

              <div className='nvmd-pet-pop'>
                <div className='nvmd-pet-shadow' aria-hidden='true' />
                <video
                  ref={idleVideoRef}
                  className='nvmd-pet-video nvmd-pet-video--idle'
                  src={IDLE_SRC}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload='auto'
                  disablePictureInPicture
                />
                {layerSrc ? (
                  <video
                    key={layerKey}
                    ref={actionVideoRef}
                    className={cn(
                      'nvmd-pet-video nvmd-pet-video--action',
                      !action && wander?.mirror && 'is-mirror',
                    )}
                    src={layerSrc}
                    autoPlay
                    muted
                    loop={layerLoop}
                    playsInline
                    preload='auto'
                    disablePictureInPicture
                    onEnded={endLayer}
                    onError={endLayer}
                  />
                ) : null}
                <div
                  className='nvmd-pet-hit'
                  role='button'
                  tabIndex={0}
                  aria-label='桌宠深深：点一下互动，右键打开菜单'
                  aria-haspopup='menu'
                  aria-expanded={menu ? true : undefined}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={(event) => finishDrag(event, true)}
                  onPointerCancel={(event) => finishDrag(event, false)}
                  onContextMenu={onContextMenu}
                  onKeyDown={onKeyDown}
                  onDragOver={onDragOver}
                  onDrop={onDrop}
                />
              </div>
            </div>
          </div>

          {menu ? (
            <div
              ref={menuRef}
              className='nvmd-pet-menu'
              role='menu'
              aria-label='深深菜单'
              style={{ left: menu.x, top: menu.y }}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
            >
              <div className='nvmd-pet-menu-head'>
                <img
                  className='nvmd-pet-menu-avatar'
                  src={AVATAR_SRC}
                  alt=''
                  draggable={false}
                />
                <div className='nvmd-pet-menu-meta'>
                  <strong>深深</strong>
                  <span>
                    {nap ? '正在打盹' : '正在摸鱼'} · 贴贴 {pats} 次
                  </span>
                </div>
              </div>
              <div className='nvmd-pet-menu-sep' />
              <button
                type='button'
                role='menuitem'
                className='nvmd-pet-menu-item is-primary'
                onClick={openChat}
              >
                <MessageSquare />
                和深深聊天…
              </button>
              <div className='nvmd-pet-menu-sep' />
              <button
                type='button'
                role='menuitem'
                className='nvmd-pet-menu-item'
                onClick={() => {
                  closeMenu();
                  pat();
                }}
              >
                <Smile />
                摸摸头
              </button>
              <button
                type='button'
                role='menuitem'
                className='nvmd-pet-menu-item'
                onClick={() => {
                  closeMenu();
                  speak();
                }}
              >
                <MessageSquare />
                说句话
              </button>
              <button
                type='button'
                role='menuitem'
                className='nvmd-pet-menu-item'
                onClick={() => {
                  closeMenu();
                  feed();
                }}
              >
                <Coffee />
                喂一口
              </button>
              <button
                type='button'
                role='menuitem'
                className='nvmd-pet-menu-item'
                onClick={() => {
                  closeMenu();
                  code();
                }}
              >
                <Code />
                写会儿代码
              </button>
              <button
                type='button'
                role='menuitem'
                className={cn(
                  'nvmd-pet-menu-item has-sub',
                  submenu && 'is-open',
                )}
                aria-haspopup='menu'
                aria-expanded={submenu ? true : undefined}
                onMouseEnter={(event) => openTalentMenu(event.currentTarget)}
                onFocus={(event) => openTalentMenu(event.currentTarget)}
                onClick={(event) => openTalentMenu(event.currentTarget)}
              >
                <Music2 />
                来段才艺
                <ChevronRight className='nvmd-pet-menu-arrow' />
              </button>
              <button
                type='button'
                role='menuitem'
                className='nvmd-pet-menu-item'
                onClick={() => {
                  closeMenu();
                  fortune();
                }}
              >
                <Ticket />
                求个签
              </button>
              <div className='nvmd-pet-menu-sep' />
              <button
                type='button'
                role='menuitem'
                className='nvmd-pet-menu-item'
                onClick={toggleNap}
              >
                {nap ? <Sun /> : <Moon />}
                {nap ? '叫醒她' : '躺平睡觉'}
              </button>
              <button
                type='button'
                role='menuitem'
                className='nvmd-pet-menu-item'
                onClick={hidePet}
              >
                <EyeOff />
                藏起来
              </button>
              <div className='nvmd-pet-menu-sep' />
              <button
                type='button'
                role='menuitem'
                className='nvmd-pet-menu-item'
                onClick={toggleLock}
              >
                {locked ? <LockOpen /> : <Lock />}
                {locked ? '解锁位置' : '锁定位置'}
              </button>
              <button
                type='button'
                role='menuitem'
                className='nvmd-pet-menu-item'
                onClick={resetPos}
              >
                <Pin />
                回到右下角
              </button>
              <button
                type='button'
                role='menuitem'
                className='nvmd-pet-menu-item'
                onClick={toggleRemind}
              >
                <Bell />
                久坐提醒：{remind ? '开' : '关'}
              </button>
              <button
                type='button'
                role='menuitem'
                className='nvmd-pet-menu-item'
                onClick={() => {
                  setSound((value) => !value);
                  closeMenu();
                }}
              >
                {sound ? <Volume2 /> : <VolumeX />}
                音效：{sound ? '开' : '关'}
              </button>
            </div>
          ) : null}

          {menu && submenu ? (
            <div
              ref={submenuRef}
              className='nvmd-pet-submenu'
              role='menu'
              aria-label='选一段才艺'
              style={{ left: submenu.x, top: submenu.y }}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
            >
              <div className='nvmd-pet-submenu-search-wrap'>
                <Search aria-hidden='true' />
                <input
                  className='nvmd-pet-submenu-search'
                  type='search'
                  value={talentQuery}
                  placeholder='搜索才艺…'
                  aria-label='搜索才艺'
                  onChange={(event) => setTalentQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    const first = shownTalents[0];
                    if (!first) return;
                    closeMenu();
                    playTalent(first);
                  }}
                />
              </div>
              <div className='nvmd-pet-submenu-list'>
                <button
                  type='button'
                  role='menuitem'
                  className='nvmd-pet-menu-item is-primary'
                  onClick={() => {
                    closeMenu();
                    talent();
                  }}
                >
                  <Dices />
                  随机来一段
                </button>
                <div className='nvmd-pet-menu-sep' />
                {shownTalents.length === 0 ? (
                  <div className='nvmd-pet-submenu-empty'>没找到这项才艺…</div>
                ) : (
                  shownTalents.map((item) => (
                    <button
                      key={item.src}
                      type='button'
                      role='menuitem'
                      className='nvmd-pet-menu-item'
                      onClick={() => {
                        closeMenu();
                        playTalent(item);
                      }}
                    >
                      {item.name}
                    </button>
                  ))
                )}
              </div>
              <div className='nvmd-pet-submenu-foot'>
                <span>共 {TALENTS.length} 个才艺 · 可搜索</span>
                <span>随机不连续重复</span>
              </div>
            </div>
          ) : null}

          {chatOpen ? (
            <PetChat
              style={chatStyle}
              chat={chat}
              onClose={() => setChatOpen(false)}
              onImportModel={() => {
                setChatOpen(false);
                void router.navigate('/translation');
              }}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
