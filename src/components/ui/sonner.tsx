import { Toaster as Sonner, type ToasterProps } from 'sonner';

/**
 * 消息提示的外观由 `styles/global.css` 中的 `.nvmd-toast` 定义：
 * 底部居中胶囊，参考 `.workbuddy/design/nvmd-style-draft.html` 的 `.toast`。
 */
const Toaster = ({ ...props }: ToasterProps) => (
  <Sonner
    className='toaster group'
    toastOptions={{
      classNames: {
        toast: 'cn-toast nvmd-toast',
      },
    }}
    {...props}
  />
);

export { Toaster };
