import { Inbox, LoaderCircle, CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import "./controls.css";

const icons = { empty: Inbox, loading: LoaderCircle, error: CircleAlert };
export function Feedback({
  kind,
  children,
  action,
}: {
  kind: keyof typeof icons;
  children: ReactNode;
  action?: ReactNode;
}) {
  const Icon = icons[kind];
  return (
    <div className={"ds-feedback ds-" + kind}>
      <Icon aria-hidden size={20} />
      <div role={kind === "error" ? "alert" : "status"}>{children}</div>
      {action}
    </div>
  );
}
