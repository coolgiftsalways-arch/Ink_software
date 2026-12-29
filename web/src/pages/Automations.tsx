import { useEffect, useState } from "react";

import { api, type Automation } from "../api.ts";
import { Loading, Notice, useReveal } from "../ui.tsx";

const NOTES = {
  live: "",
  test: "Test mode: nothing is sent. Open an enquiry to see what would have been sent.",
  not_set_up: "WhatsApp isn’t connected yet, so these messages are not sent.",
};

export default function Automations() {
  const [automations, setAutomations] = useState<Automation[]>();
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const scope = useReveal<HTMLDivElement>(Boolean(automations));

  useEffect(() => {
    document.title = "Automations | Ink Convention";
    api<{ automations: Automation[] }>("/automations")
      .then((data) => setAutomations(data.automations))
      .catch((loadError: Error) => setError(loadError.message));
  }, []);

  async function toggle({ kind, enabled }: Automation) {
    const show = (value: boolean) =>
      setAutomations((old) => old?.map((item) => (item.kind === kind ? { ...item, enabled: value } : item)));
    setSaving(kind);
    setError("");
    show(!enabled); // Moves at once, and goes back if saving fails
    try {
      const data = await api<{ automations: Automation[] }>("/automations", {
        method: "PATCH",
        body: { kind, enabled: !enabled },
      });
      setAutomations(data.automations);
    } catch (saveError) {
      show(enabled);
      setError((saveError as Error).message);
    } finally {
      setSaving("");
    }
  }

  const problem = automations?.find((item) => item.sending !== "live")?.sending;

  return (
    <div className="settings" ref={scope}>
      <h1>Automations</h1>
      <p className="intro">
        WhatsApp messages Ink Convention sends for you, between 9 am and 8 pm. Clients can
        reply STOP at any time.
      </p>
      {problem && <p className="tip">{NOTES[problem]}</p>}
      <Notice>{error}</Notice>
      {!automations && !error && <Loading />}
      {automations?.map((item) => (
        <section className="card automation" key={item.kind} data-reveal>
          <header>
            <div>
              <h2>{item.title}</h2>
              <p>{item.when}. Goes to {item.to === "client" ? "the client" : "you"}.</p>
            </div>
            <button
              type="button"
              className="switch"
              role="switch"
              aria-checked={item.enabled}
              aria-label={item.title}
              disabled={saving === item.kind}
              onClick={() => toggle(item)}
            />
          </header>
          <blockquote>{item.preview}</blockquote>
        </section>
      ))}
    </div>
  );
}
