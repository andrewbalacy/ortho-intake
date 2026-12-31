import type { StatusKind } from "@/lib/chart/chart";
import { StatusGlyph } from "./Icon";
import RetryButton from "./RetryButton";

interface Props {
  kind: StatusKind;
  title: string;
  children?: React.ReactNode;
}

// An empty or failed part of a chart. Only a failure offers a retry.
export default function StateMessage({ kind, title, children }: Props) {
  return (
    <div className="state">
      <StatusGlyph kind={kind} />
      <div>
        <p className="state-title">{title}</p>
        {children && <p className="state-detail">{children}</p>}
        {kind === "failed" && <RetryButton />}
      </div>
    </div>
  );
}
