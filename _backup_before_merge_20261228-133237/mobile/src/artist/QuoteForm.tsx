import { useState } from "react";

import { api, rupees, type Enquiry } from "../api";
import { indiaDay, longDay } from "../dates";
import { useStudio } from "../session";
import { Button, Card, Choices, Field, Notice, Title, useWork } from "../ui";
import { DayField } from "./Month";

const FOLLOW_UPS = [["1", "Tomorrow"], ["2", "In 2 days"], ["3", "In 3 days"], ["7", "In a week"], ["none", "Never"]] as const;

export const hello = (clientName: string, studioName: string) => `Hi ${clientName.split(/\s+/)[0]}, this is ${studioName}.`;

/* "3,000" is fine too. */
export const readAmount = (text: string) => Number(text.replace(/[,\s₹]/g, "")) || 0;

export function QuoteForm({ enquiry, onSaved, onCancel }: { enquiry: Enquiry; onSaved: (enquiry: Enquiry) => void; onCancel: () => void }) {
  const studio = useStudio();
  const last = enquiry.quotes[0];
  const [amount, setAmount] = useState(last ? String(last.amountPaise / 100) : "");
  const [day, setDay] = useState((enquiry.preferredDate ?? "") >= indiaDay() ? enquiry.preferredDate! : "");
  const [time, setTime] = useState("");
  const [followUp, setFollowUp] = useState("2");
  const [ownMessage, setOwnMessage] = useState<string>();
  const { busy, error, run } = useWork();

  // The message follows the price and the date until the artist changes it.
  const when = [day && `on ${longDay(day)}`, time.trim() && `at ${time.trim()}`].filter(Boolean).join(" ");
  const suggested = [
    hello(enquiry.clientName, studio.name),
    `The price for your tattoo is ${readAmount(amount) ? rupees(readAmount(amount) * 100) : "₹…"}.`,
    when && `I can do it ${when}.`,
    "Would you like to book it?",
  ].filter(Boolean).join(" ");
  const message = ownMessage ?? suggested;

  const save = () =>
    run("save", async () => {
      const body = { amount: readAmount(amount), offeredDate: day, offeredTime: time, message, followUp };
      onSaved((await api<{ enquiry: Enquiry }>(`/enquiries/${enquiry.id}/quotes`, "POST", body)).enquiry);
    });

  return (
    <Card>
      <Title>{last ? "New quote" : "Your quote"}</Title>
      <Field label="Price in ₹" value={amount} onChangeText={setAmount} keyboardType="number-pad" placeholder="5000" />
      <DayField label="Date (optional)" day={day} onDay={setDay} canClear />
      <Field label="Time (optional)" value={time} onChangeText={setTime} placeholder="4 pm" maxLength={30} />
      <Field label="Message to the client" value={message} onChangeText={setOwnMessage} multiline maxLength={1500} />
      <Choices label="If they don’t book, follow up" options={[...FOLLOW_UPS]} isChosen={(value) => value === followUp} onChoose={setFollowUp} />
      <Notice text={error} />
      <Button label="Save quote" busy={busy !== ""} onPress={save} />
      <Button label="Cancel" kind="light" onPress={onCancel} />
    </Card>
  );
}
