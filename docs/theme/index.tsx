// 首页的仿 IDE 代码演示（quickinfo 悬浮卡、报错悬浮卡与终端面板），
// 挂在 afterFeatures 插槽。
import {
  EditLink as DefaultEditLink,
  IconEdit,
  Layout as DefaultLayout,
  Link,
  SvgWrapper,
  useEditLink,
} from "@rspress/core/theme-original";
import { HeroDemo } from "./components/HeroDemo";

export * from "@rspress/core/theme-original";

export function Layout(props: Parameters<typeof DefaultLayout>[0]) {
  return <DefaultLayout {...props} afterFeatures={<HeroDemo />} />;
}

// 两个编辑入口共用此组件。API 树只有总览有手写源，类型页保留 TypeDoc 的源码链接。
export function EditLink(props: Parameters<typeof DefaultEditLink>[0]) {
  const edit = useEditLink();
  if (!edit) return null;
  const api = edit.link.match(/\/(en|zh)\/api\/(.+)$/);
  if (!api) return <DefaultEditLink {...props} />;
  if (api[2] !== "index.md") return null;
  const href = edit.link.replace(api[0], `/scripts/api-overview/${api[1]}.md`);
  return (
    <Link
      href={href}
      className={props.isOutline ? "rp-outline__action-row rp-edit-link" : "rp-edit-link"}
    >
      {props.isOutline ? (
        <>
          <SvgWrapper icon={IconEdit} width="16" height="16" />
          <span>{edit.text}</span>
        </>
      ) : (
        edit.text
      )}
    </Link>
  );
}
