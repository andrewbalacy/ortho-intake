"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import { addAsk } from "@/lib/intake/deskStore";

// For any worry at the front desk. Nobody there has to judge how serious it is, and the
// dialog never suggests that the screen has called someone.
export default function StaffDialog({ patientId, onClose }: { patientId: string; onClose: (noted: boolean) => void }) {
  const [text, setText] = useState("");
  return (
    <Modal label="Get clinical staff" className="reset-dialog" onClose={() => onClose(false)}>
      <div className="panel-head">
        <h2>Get clinical staff now</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={() => onClose(false)}>
          <Icon name="close" />
        </button>
      </div>
      <form
        className="desk-ask"
        onSubmit={(e) => {
          e.preventDefault();
          addAsk(patientId, text);
          onClose(Boolean(text.trim()));
        }}
      >
        <p>
          If you are worried or unsure, go and get someone. <b>This screen does not alert anyone.</b> You never have to
          decide how serious it is.
        </p>
        <label htmlFor="desk-ask">What did you see or hear? Optional</label>
        <textarea id="desk-ask" maxLength={240} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="desk-main" disabled={!text.trim()}>
          Add note for clinical staff
        </button>
      </form>
    </Modal>
  );
}
