import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, FileCheck, Phone, Printer, Trash2, Users } from "lucide-react";

import { api, dateOf, dateTime, longDay, STATUS_LABELS, timeAgo, type Status } from "../api.ts";
import { useStudio } from "../Dashboard.tsx";
import { Button, Field, HoldButton, Loading, LoadingRows, Notice } from "../ui.tsx";
import { WhatsApp } from "./Quote.tsx";

interface ClientRow {
  id: string;
  name: string;
  phone: string;
  requests: number;
  tattoos: number;
  lastAt: string;
}

const PAGE = 50;

export default function Clients() {
  const [search, setSearch] = useState("");
  const [amount, setAmount] = useState(PAGE);
  const [page, setPage] = useState<{ clients: ClientRow[]; hasMore: boolean }>();
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Clients | Ink Convention";
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<{ clients: ClientRow[]; hasMore: boolean }>(`/clients?${new URLSearchParams({ search, amount: String(amount) })}`, { signal: controller.signal })
        .then((data) => {
          setPage(data);
          setError("");
        })
        .catch((loadError: Error) => loadError.name !== "AbortError" && setError(loadError.message));
    }, search ? 250 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, amount]);

  return (
    <div className="settings">
      <h1>Clients</h1>
      <input className="input" type="search" aria-label="Search by name or number" placeholder="Search by name or number" value={search} onChange={(event) => { setSearch(event.target.value); setAmount(PAGE); }} />
      <Notice>{error}</Notice>
      {!page && !error && <LoadingRows faces />}
      {page?.clients.length === 0 && (
        <section className="card empty-card">
          <Users size={30} aria-hidden="true" />
          <p>{search ? "Nobody with that name or number." : "Everybody who sends you a request appears here."}</p>
        </section>
      )}
      {page && page.clients.length > 0 && (
        <ul className="client-list">
          {page.clients.map((client) => (
            <li key={client.id}>
              <Link to={`/clients/${client.id}`}>
                <i aria-hidden="true">{[...client.name][0]?.toUpperCase()}</i>
                <span>
                  <strong>{client.name}</strong>
                  {client.tattoos > 0
                    ? `${client.tattoos} ${client.tattoos === 1 ? "tattoo" : "tattoos"} done`
                    : `${client.requests} ${client.requests === 1 ? "request" : "requests"}`}
                </span>
                <time dateTime={client.lastAt}>{timeAgo(client.lastAt)}</time>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {page?.hasMore && <Button kind="light" onClick={() => setAmount(amount + PAGE)}>Show more</Button>}
    </div>
  );
}

interface Client {
  id: string;
  name: string;
  phone: string;
  createdAt: string;
  enquiries: { id: string; idea: string; status: Status; createdAt: string }[];
  consents: { id: string; tattoo: string; createdAt: string }[];
}

export function ClientPage() {
  const { id } = useParams();
  const { studio } = useStudio();
  const navigate = useNavigate();
  const [client, setClient] = useState<Client>();
  const [name, setName] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setClient(undefined);
    api<{ client: Client }>(`/clients/${id}`)
      .then((data) => {
        setClient(data.client);
        document.title = `${data.client.name} | Ink Convention`;
      })
      .catch((loadError: Error) => setError(loadError.message));
  }, [id]);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const rename = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await api(`/clients/${id}`, { method: "PATCH", body: { name } });
      setClient((old) => old && { ...old, name: name!.trim() });
      setName(undefined);
    });
  };

  const back = <Link className="back back--room" to="/clients"><ArrowLeft size={18} aria-hidden="true" /> Clients</Link>;
  if (!client) return <>{back}{error ? <Notice>{error}</Notice> : <Loading />}</>;
  return (
    <div className="settings">
      {back}
      <section className="card">
        {name === undefined ? (
          <div className="title-row">
            <h1>{client.name}</h1>
            <Button kind="light" onClick={() => setName(client.name)}>Rename</Button>
          </div>
        ) : (
          <form className="form" onSubmit={rename}>
            <Field label="Name" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} required autoFocus />
            <div className="actions">
              <Button type="submit" busy={busy}>Save</Button>
              <Button kind="light" onClick={() => setName(undefined)}>Cancel</Button>
            </div>
          </form>
        )}
        <p>+{client.phone}, your client since {dateOf(client.createdAt)}</p>
        <Notice>{error}</Notice>
        <div className="actions">
          <WhatsApp kind="dark" phone={client.phone} text={`Hi ${client.name.split(/\s+/)[0]}, this is ${studio.name}.`} label="WhatsApp" />
          <a className="button button--light" href={`tel:+${client.phone}`}><Phone size={18} aria-hidden="true" /> Call</a>
        </div>
      </section>
      <section className="card">
        <h2>Requests</h2>
        <ul className="plain-list">
          {client.enquiries.map((enquiry) => (
            <li key={enquiry.id}>
              <Link to={`/enquiries/${enquiry.id}`}>{enquiry.idea}<small>{dateOf(enquiry.createdAt)}</small></Link>
              <span className={`badge badge--${enquiry.status}`}>{STATUS_LABELS[enquiry.status]}</span>
            </li>
          ))}
        </ul>
        {!client.enquiries.length && <p>No requests. You deleted them.</p>}
      </section>
      <section className="card">
        <h2>Signed consent</h2>
        <ul className="plain-list">
          {client.consents.map((consent) => (
            <li key={consent.id}>
              <Link to={`/consents/${consent.id}`}>{consent.tattoo}<small>Signed {dateTime(consent.createdAt)}</small></Link>
              <FileCheck size={20} aria-hidden="true" />
            </li>
          ))}
        </ul>
        {!client.consents.length && <p>Nothing signed yet. The form appears in their Design Room when you book a date.</p>}
      </section>
      <section className="card">
        <h2>Delete this client</h2>
        <p>Only when they ask for it. This deletes their number, requests, chats, photos, reviews and signed forms. It can’t be undone.</p>
        <HoldButton
          busy={busy}
          question={`Delete ${client.name} and everything about them for good?`}
          onConfirm={() => void run(async () => {
            await api(`/clients/${id}`, { method: "DELETE" });
            navigate("/clients", { replace: true });
          })}
        >
          <Trash2 size={17} aria-hidden="true" /> Hold to delete
        </HoldButton>
      </section>
    </div>
  );
}

interface Consent {
  clientId: string;
  phone: string;
  tattoo: string;
  legalName: string;
  birthDate: string;
  emergency: string;
  answers: { question: string; answer: boolean }[];
  notes: string;
  text: string;
  signature: string;
  createdAt: string;
}

/* The signed form, ready to print or save as a PDF. */
export function ConsentPage() {
  const { id } = useParams();
  const { studio } = useStudio();
  const [consent, setConsent] = useState<Consent>();
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ consent: Consent }>(`/consents/${id}`)
      .then((data) => {
        setConsent(data.consent);
        document.title = `Consent ${data.consent.legalName}`; // Also the name of the PDF
      })
      .catch((loadError: Error) => setError(loadError.message));
  }, [id]);
  if (!consent) return error ? <Notice>{error}</Notice> : <Loading />;
  const details = [
    ["Name", consent.legalName],
    ["Date of birth", longDay(consent.birthDate).replace(/^\w+,? /, "") + ` ${consent.birthDate.slice(0, 4)}`],
    ["Phone", `+${consent.phone}`],
    ["Emergency contact", consent.emergency || "Not given"],
    ["Tattoo", consent.tattoo],
  ];
  return (
    <div className="settings paper">
      <div className="actions no-print">
        <Link className="button button--light" to={`/clients/${consent.clientId}`}><ArrowLeft size={18} aria-hidden="true" /> Client</Link>
        <Button onClick={() => window.print()}><Printer size={18} aria-hidden="true" /> Print or save as PDF</Button>
      </div>
      <article className="card">
        <h1>Tattoo consent</h1>
        <p>{studio.name}, {[studio.address, studio.city].filter(Boolean).join(", ")}</p>
        <dl>{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <h2>Health</h2>
        <ul className="plain-list">
          {consent.answers.map(({ question, answer }) => (
            <li key={question} className={answer ? "said-yes" : ""}><span>{question}</span><strong>{answer ? "Yes" : "No"}</strong></li>
          ))}
        </ul>
        {consent.notes && <p><strong>More about it:</strong> {consent.notes}</p>}
        <h2>What was agreed</h2>
        <p className="keep-lines">{consent.text}</p>
        <figure>
          <svg className="signature" viewBox="0 0 600 200" role="img" aria-label={`Signature of ${consent.legalName}`}><path d={consent.signature} /></svg>
          <figcaption>Signed by {consent.legalName}, {dateTime(consent.createdAt)}, {consent.createdAt.slice(0, 4)}</figcaption>
        </figure>
      </article>
    </div>
  );
}
