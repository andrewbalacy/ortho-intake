"use client";

import { Icon } from "@/components/ui/Icon";
import { linesOf } from "@/lib/intake/preview";
import { titleOf } from "@/lib/intake/questions";
import type { Concern, Group, Visit } from "@/lib/intake/types";
import { ownerOf } from "@/lib/intake/visit";

interface Props {
  visit: Visit;
  concern: Concern;
  group: Group;
  onOpen: () => void;
  onSplit: () => void;
}

// Stands in for questions that another concern has answered for both.
export default function SharedAnswers({ visit, concern, group, onOpen, onSplit }: Props) {
  const owner = titleOf(ownerOf(visit, concern, group)).toLowerCase();
  const texts = linesOf(visit, concern)
    .filter((l) => l.group === group)
    .map((l) => [l.text, l.words && `“${l.words}”`].filter(Boolean).join(" "));
  return (
    <div className="shared">
      <Icon name="shared" />
      <p>
        <small>Shared with {owner}</small>
        {texts.length ? texts.join(" ") : "Not asked yet."}
      </p>
      <button type="button" className="text-button" onClick={onOpen}>
        Change for both
      </button>
      <button type="button" className="text-button" onClick={onSplit}>
        Answer separately
      </button>
    </div>
  );
}
