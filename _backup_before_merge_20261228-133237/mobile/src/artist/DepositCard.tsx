import { useState } from "react";
import { Text } from "react-native";

import { rupees, type Room } from "../api";
import { color } from "../theme";
import { Button, Card, Field, Notice, Title, useWork } from "../ui";
import { readAmount } from "./QuoteForm";

/* The money goes straight to the artist, so only they can say if it arrived. */
export function DepositCard({ room, act }: { room: Room; act: (path: string, body: object) => Promise<unknown> }) {
  const { deposit, upiId, status } = room;
  const [isAsking, setAsking] = useState(false);
  const [amount, setAmount] = useState(room.depositPaise ? String(room.depositPaise / 100) : "");
  const { busy, error, run } = useWork();
  const answer = (value: string) => () => run(value, () => act("/deposit/answer", { deposit: deposit!.number, answer: value }));

  if (deposit?.state === "paid") {
    return (
      <Card>
        <Title>{`Did ${rupees(deposit.amountPaise)} arrive?`}</Title>
        <Text style={text}>
          The client says they paid{deposit.note ? `, reference ${deposit.note}` : ""}. Look in your own UPI app or bank first. A screenshot is not proof.
        </Text>
        <Notice text={error} />
        <Button label="Yes, it arrived" busy={busy === "received"} onPress={answer("received")} />
        <Button label="Not yet" kind="light" busy={busy === "missing"} onPress={answer("missing")} />
      </Card>
    );
  }
  if (deposit?.state === "asked") {
    return (
      <Card>
        <Title>{`Waiting for the deposit of ${rupees(deposit.amountPaise)}`}</Title>
        <Notice text={error} />
        <Button label="It arrived" kind="light" busy={busy === "received"} onPress={answer("received")} />
        <Button label="No deposit needed" kind="light" busy={busy === "waived"} onPress={answer("waived")} />
      </Card>
    );
  }
  if (deposit?.state === "received") return <Notice good text={`Deposit of ${rupees(deposit.amountPaise)} received.`} />;
  if (status === "completed" || status === "declined") return null;
  if (!upiId) return <Text style={text}>Want a deposit? Add your UPI ID on the website, under Settings.</Text>;
  if (!isAsking) return <Button label="Ask for a deposit" kind="light" icon="cash-outline" onPress={() => setAsking(true)} />;
  return (
    <Card>
      <Field label="Deposit in ₹" value={amount} onChangeText={setAmount} keyboardType="number-pad" />
      <Notice text={error} />
      <Button
        label="Ask for it"
        busy={busy !== ""}
        onPress={() => run("ask", async () => { await act("/deposit", { amount: readAmount(amount) }); setAsking(false); })}
      />
      <Button label="Cancel" kind="light" onPress={() => setAsking(false)} />
    </Card>
  );
}

const text = { fontSize: 15, lineHeight: 22, color: color.muted };
