import { useEffect, useState } from "react";
import { Star } from "lucide-react";

import { api, dateOf, type Review } from "../api.ts";
import { Button, Loading, Notice, Stars } from "../ui.tsx";

export default function Reviews() {
  const [reviews, setReviews] = useState<Review[]>();
  const [open, setOpen] = useState("");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Reviews | Ink Convention";
    api<{ reviews: Review[] }>("/reviews")
      .then((data) => setReviews(data.reviews))
      .catch((loadError: Error) => setError(loadError.message));
  }, []);

  async function save(id: string) {
    setBusy(true);
    setError("");
    try {
      setReviews((await api<{ reviews: Review[] }>(`/reviews/${id}/reply`, { method: "PUT", body: { reply } })).reviews);
      setOpen("");
    } catch (saveError) {
      setError((saveError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const average = reviews?.length ? reviews.reduce((sum, review) => sum + review.stars, 0) / reviews.length : 0;
  return (
    <div className="settings">
      <h1>Reviews</h1>
      <p className="intro">
        {average
          ? `${average.toFixed(1)} out of 5, from ${reviews!.length} ${reviews!.length === 1 ? "client" : "clients"}. Everybody sees these on your page.`
          : "Clients can write one in their Design Room after you tap “Tattoo done”."}
      </p>
      <Notice>{error}</Notice>
      {!reviews && !error && <Loading />}
      {reviews?.length === 0 && (
        <section className="card empty-card">
          <Star size={30} aria-hidden="true" />
          <p>No reviews yet. Finish a tattoo, then ask for one from the enquiry.</p>
        </section>
      )}
      {reviews?.map((review) => (
        <section className="card review" key={review.id}>
          <header><strong>{review.name}</strong><Stars value={review.stars} /><time dateTime={review.createdAt}>{dateOf(review.createdAt)}</time></header>
          {review.text && <p>{review.text}</p>}
          {open === review.id ? (
            <>
              <textarea className="input" aria-label="Your answer" rows={3} maxLength={600} value={reply} onChange={(event) => setReply(event.target.value)} autoFocus />
              <div className="actions">
                <Button busy={busy} onClick={() => void save(review.id)}>Save answer</Button>
                <Button kind="light" onClick={() => setOpen("")}>Cancel</Button>
              </div>
            </>
          ) : (
            <>
              {review.reply && <blockquote>{review.reply}</blockquote>}
              <Button kind="light" onClick={() => { setOpen(review.id); setReply(review.reply); }}>{review.reply ? "Change answer" : "Answer"}</Button>
            </>
          )}
        </section>
      ))}
    </div>
  );
}
