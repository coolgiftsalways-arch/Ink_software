import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Check, ImagePlus, Trash2, UserRound } from "lucide-react";
import { ArrowLeft, ArrowRight, Check, ImagePlus, Trash2, UserRound } from "lucide-react";

import { api, type Photo, type PortfolioDetails, type Studio } from "../api.ts";
import { pageSteps } from "../../../server/finished.ts";
import { api, type Photo, type PortfolioDetails } from "../api.ts";
import { useStudio } from "../App.tsx";
import { PhotoError, photoUrl, preparePhoto } from "../photo.ts";
import { Button, Field, Loading, Notice, useReveal } from "../ui.tsx";
import { ShareLink } from "./Settings.tsx";
import { DEFAULT_THEME, FILTERS, THEMES } from "../themes.ts";

interface Portfolio {
  details: PortfolioDetails & { showAddress: boolean };
  photos: Photo[];
  profilePhotoId: string | null;
  allStyles: string[];
  maxPhotos: number;
}

/* A button that opens the photo picker. */
function PickPhotos({
  label,
  many = false,
  busy,
  onPick,
}: {
  label: string;
  many?: boolean;
  busy: boolean;
  onPick: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple={many}
        hidden
        aria-label={label}
        onChange={(event) => {
          onPick([...(event.target.files ?? [])]);
          event.target.value = ""; // The same photo can be picked again.
        }}
      />
      <Button kind={many ? "coral" : "light"} busy={busy} onClick={() => input.current?.click()}>
        <ImagePlus size={18} aria-hidden="true" /> {label}
      </Button>
    </>
  );
}

function DetailsForm({
  portfolio,
  onSaved,
}: {
  portfolio: Portfolio;
  onSaved: (portfolio: Portfolio) => void;
}) {
  const { studio } = useStudio();
  const [form, setForm] = useState(() => {
    const { startedYear, startingPricePaise, ...rest } = portfolio.details;
    return {
      ...rest,
      startedYear: startedYear ? String(startedYear) : "",
      startingPrice: startingPricePaise ? String(startingPricePaise / 100) : "",
    };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const set = (values: Partial<typeof form>) => {
    setForm((old) => ({ ...old, ...values }));
    setSaved(false);
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const fresh = await api<Portfolio>("/portfolio", {
        method: "PUT",
        body: {
          ...form,
          startedYear: form.startedYear ? Number(form.startedYear) : null,
          startingPrice: form.startingPrice ? Number(form.startingPrice) : null,
        },
      });
      onSaved(fresh);
      set({ instagram: fresh.details.instagram });
      setSaved(true);
    } catch (saveError) {
      setError((saveError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={save}>
      <Field label="About you">
        {(props) => (
          <textarea {...props} rows={5} maxLength={1200} value={form.bio} placeholder="How you started, what you love to tattoo, what a client can expect" onChange={(event) => set({ bio: event.target.value })} />
        )}
      </Field>
      <fieldset className="choices">
        <legend>Your styles (up to 8)</legend>
        {portfolio.allStyles.map((style) => {
          const chosen = form.styles.includes(style);
          return (
            <button
              key={style}
              type="button"
              aria-pressed={chosen}
              disabled={!chosen && form.styles.length >= 8}
              onClick={() =>
                set({
                  styles: chosen
                    ? form.styles.filter((item) => item !== style)
                    : [...form.styles, style],
                })
              }
            >
              {style}
            </button>
          );
        })}
      </fieldset>
      <div className="pair">
        <Field label="Tattooing since" type="number" inputMode="numeric" placeholder="2018" min={1950} max={new Date().getFullYear()} value={form.startedYear} onChange={(event) => set({ startedYear: event.target.value })} />
        <Field label="Prices start at ₹" type="number" inputMode="numeric" placeholder="3000" min={1} max={1_000_000} value={form.startingPrice} onChange={(event) => set({ startingPrice: event.target.value })} />
      </div>
      <Field label="Instagram" placeholder="@yourname" maxLength={120} value={form.instagram} onChange={(event) => set({ instagram: event.target.value })} />
      <Field label="Opening hours" placeholder="Tuesday to Sunday, 11 am to 8 pm" maxLength={200} value={form.hours} onChange={(event) => set({ hours: event.target.value })} />
      <fieldset className="choices questions">
        <legend>Your own questions for the chat</legend>
        <small>
          Your page has a chat with quick answers about prices, booking, pain and healing. Add what
          else clients often ask you, such as deposits or walk-ins.
        </small>
        {form.questions.map((item, index) => {
          const change = (values: Partial<typeof item>) =>
            set({ questions: form.questions.map((old, at) => (at === index ? { ...old, ...values } : old)) });
          return (
            <div key={index}>
              <Field label={`Question ${index + 1}`} placeholder="Do I pay a deposit?" maxLength={80} required value={item.question} onChange={(event) => change({ question: event.target.value })} />
              <Field label="Answer">
                {(props) => (
                  <textarea {...props} rows={2} maxLength={400} required value={item.answer} onChange={(event) => change({ answer: event.target.value })} />
                )}
              </Field>
              <button type="button" className="link" onClick={() => set({ questions: form.questions.filter((_, at) => at !== index) })}>
                Remove question {index + 1}
              </button>
            </div>
          );
        })}
        {form.questions.length < 6 && (
          <Button kind="light" onClick={() => set({ questions: [...form.questions, { question: "", answer: "" }] })}>
            Add a question
          </Button>
        )}
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={form.showAddress} onChange={(event) => set({ showAddress: event.target.checked })} />
        Show my studio address to everybody
      </label>
      {form.showAddress && !studio.address && (
        <p className="tip">Add your address in Settings first.</p>
      )}
      <Notice>{error}</Notice>
      <Notice good>{saved && "Saved. Your page is up to date."}</Notice>
      <Button type="submit" busy={busy}>Save details</Button>
    </form>
  );
}

function PhotoCard({
  photo,
  slug,
  allStyles,
  isFirst,
  isLast,
  busy,
  onChange,
  onMove,
  onHero,
  onDelete,
}: {
  photo: Photo;
  slug: string;
  allStyles: string[];
  isFirst: boolean;
  isLast: boolean;
  busy: boolean;
  onChange: (values: { title: string; style: string }) => void;
  onMove: (step: number) => void;
  onHero: () => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState(photo.title);
  const name = photo.title || "this photo";
  return (
    <li>
      <img src={photoUrl(slug, photo.id)} alt={photo.title || "Tattoo"} loading="lazy" />
      {isFirst && <span className="cover">Cover</span>}
      <input
        className="input"
        aria-label="Title"
        placeholder="Title"
        maxLength={80}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        onBlur={() => title.trim() !== photo.title && onChange({ title, style: photo.style })}
      />
      <select
        className="input"
        aria-label="Style"
        value={photo.style}
        onChange={(event) => onChange({ title, style: event.target.value })}
      >
        <option value="">No style</option>
        {allStyles.map((style) => <option key={style}>{style}</option>)}
      </select>
      <div>
        <button type="button" aria-label={`Move ${name} forward`} disabled={busy || isFirst} onClick={() => onMove(-1)}>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <button type="button" aria-label={`Move ${name} back`} disabled={busy || isLast} onClick={() => onMove(1)}>
          <ArrowRight size={18} aria-hidden="true" />
        </button>
        {!isFirst && (
          <button type="button" className="hero-pick" disabled={busy} onClick={onHero}>
            Use as hero
          </button>
        )}
        <button type="button" aria-label={`Delete ${name}`} disabled={busy} onClick={onDelete}>
          <Trash2 size={18} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

/* What is still missing, and what the artist gets for it. */
function Checklist({ portfolio }: { portfolio: Portfolio }) {
  const steps = pageSteps(portfolio);
  const left = steps.filter((step) => step.isNeeded && !step.isDone).length;
  const done = steps.filter((step) => step.isDone).length;
  if (done === steps.length) return null;
  return (
    <section className="card checklist" data-reveal aria-labelledby="checklist">
      <header>
        <h2 id="checklist">{left ? "Finish your page" : "Make your page even better"}</h2>
        <span>{done} of {steps.length} done</span>
      </header>
      <progress max={steps.length} value={done} aria-label="Your page" />
      <p>
        {left
          ? "Clients choose the artist who shows more. “Find an artist” only shows finished pages. Your own link always works."
          : "Your page has everything it needs for “Find an artist”. These extras help clients trust you."}
      </p>
      <ul>
        {steps.map((step) => (
          <li key={step.id} className={step.isDone ? "is-done" : ""}>
            <i aria-hidden="true">{step.isDone && <Check size={15} strokeWidth={3} />}</i>
            {step.isDone ? (
              <span>{step.name}<span className="sr"> (done)</span></span>
            ) : (
              <a href={step.id === "photos" ? "#my-work" : "#about-me"}>{step.name}</a>
            )}
            {!step.isDone && <small>{step.now || (step.isNeeded ? "Needed" : "Extra")}</small>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function MyPage() {
  const { studio, setStudio } = useStudio();
  const [themeId, setThemeId] = useState(studio.theme || DEFAULT_THEME.id);
  const [themeError, setThemeError] = useState("");
  const [filter, setFilter] = useState<string>("All");

  async function chooseTheme(id: string) {
    setThemeId(id);
    setThemeError("");
    try {
      const saved = await api<{ studio: Studio }>("/studio/theme", { method: "PUT", body: { theme: id } });
      setStudio(saved.studio);
    } catch (saveError) {
      setThemeError((saveError as Error).message);
    }
  }
  const [portfolio, setPortfolio] = useState<Portfolio>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const scope = useReveal<HTMLDivElement>(Boolean(portfolio));

  useEffect(() => {
    document.title = "My page | Ink Studio";
    api<Portfolio>("/portfolio")
      .then(setPortfolio)
      .catch((loadError: Error) => setError(loadError.message));
  }, []);

  async function run(label: string, work: () => Promise<Portfolio>) {
    setBusy(label);
    setError("");
    try {
      setPortfolio(await work());
    } catch (workError) {
      setError((workError as Error).message);
    } finally {
      setBusy("");
    }
  }

  /* One by one, so a slow phone or connection can keep up. */
  async function upload(files: File[], kind: "work" | "profile") {
    const problems: string[] = [];
    setError("");
    for (const [index, file] of files.entries()) {
      setBusy(files.length > 1 ? `Adding ${index + 1} of ${files.length}` : "Adding your photo");
      try {
        const photo = await preparePhoto(file);
        setPortfolio(
          await api<Portfolio>("/portfolio/photos", { method: "POST", body: { ...photo, kind } }),
        );
      } catch (uploadError) {
        const { message } = uploadError as Error;
        if (!(uploadError instanceof PhotoError)) {
          problems.push(message);
          break; // No connection, or the page is full. The rest would fail too.
        }
        problems.push(`${file.name} ${message}`);
      }
    }
    setBusy("");
    setError(problems.join(" "));
  }

  if (!portfolio) return error ? <Notice>{error}</Notice> : <Loading />;
  const { photos, profilePhotoId, allStyles, maxPhotos } = portfolio;

  function makeHero(index: number) {
    const ids = photos.map((photo) => photo.id);
    const [picked] = ids.splice(index, 1);
    ids.unshift(picked!);
    void run("Saving", () => api("/portfolio/photos/order", { method: "PUT", body: { ids } }));
  }

  function move(index: number, step: number) {
    const ids = photos.map((photo) => photo.id);
    [ids[index], ids[index + step]] = [ids[index + step]!, ids[index]!];
    void run("Moving", () => api("/portfolio/photos/order", { method: "PUT", body: { ids } }));
  }

  return (
    <div className="settings mypage" ref={scope}>
      {photos.length > 0 && (
        <section className="card mp-hero" data-reveal>
          <img src={photoUrl(studio.slug, photos[0]!.id, "large")} alt="" />
          <div>
            <strong>{studio.name}</strong>
            <span>{studio.city}</span>
          </div>
        </section>
      )}
      <h1>My page</h1>
      <p className="intro">
        Your own website for clients: your work, your details and the request form, all behind
        one link.
      </p>
      <section className="card mp-share" data-reveal>
        <ShareLink slug={studio.slug} />
      </section>
      <Checklist portfolio={portfolio} />

      <section className="card mp-work" data-reveal>
      <section className="card" id="my-work" data-reveal>
        <h2>Your work</h2>
        <p>
          The first photo is your cover. Only add tattoos you made, and photos your client
          agreed to share.
        </p>
        <div className="upload">
          <PickPhotos
            many
            label="Add photos"
            busy={Boolean(busy)}
            onPick={(files) => void upload(files.slice(0, maxPhotos - photos.length), "work")}
          />
          <small role="status">{busy || `${photos.length} of ${maxPhotos} photos`}</small>
        </div>
        {photos.length > 0 && photos.length < 3 && !busy && (
          <p className="tip">With 3 or more photos, they also become the banner at the top of your page.</p>
        )}
        <Notice>{error}</Notice>
        {photos.length > 0 && (
          <ul className="work-edit">
            {photos.map((photo, index) => (
              <PhotoCard
                key={photo.id}
                photo={photo}
                slug={studio.slug}
                allStyles={allStyles}
                isFirst={index === 0}
                isLast={index === photos.length - 1}
                busy={Boolean(busy)}
                onMove={(step) => move(index, step)}
                onHero={() => makeHero(index)}
                onChange={(values) =>
                  void run("Saving", () =>
                    api(`/portfolio/photos/${photo.id}`, { method: "PATCH", body: values }),
                  )
                }
                onDelete={() => {
                  if (!window.confirm("Delete this photo from your page?")) return;
                  void run("Deleting", () =>
                    api(`/portfolio/photos/${photo.id}`, { method: "DELETE" }),
                  );
                }}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="card mp-about" data-reveal>
      <section className="card" id="about-me" data-reveal>
        <h2>About you</h2>
        <div className="profile-edit">
          {profilePhotoId ? (
            <img src={photoUrl(studio.slug, profilePhotoId)} alt="You" />
          ) : (
            <span><UserRound size={34} aria-hidden="true" /></span>
          )}
          <PickPhotos
            label={profilePhotoId ? "Change your photo" : "Add your photo or logo"}
            busy={Boolean(busy)}
            onPick={(files) => void upload(files.slice(0, 1), "profile")}
          />
        </div>
        <DetailsForm portfolio={portfolio} onSaved={setPortfolio} />
      </section>

      <section className="card mp-theme" data-reveal>
        <div className="theme-head">
          <div>
            <h2>Website Look</h2>
            <p>Choose one of 20 looks. Your photos and text stay the same.</p>
          </div>
          <div className="theme-filters" role="group" aria-label="Filter looks">
            {FILTERS.map((item) => (
              <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>
                {item}
              </button>
            ))}
          </div>
        </div>
        <div className="theme-grid">
          {THEMES.filter((look) => filter === "All" || look.categories.includes(filter)).map((look) => (
            <button key={look.id} type="button" className="look" aria-pressed={themeId === look.id} onClick={() => void chooseTheme(look.id)}>
              <img className="look-img" src={`/looks/look-${String(look.no).padStart(2, "0")}.jpg`} alt="" loading="lazy" />
              <span className="look-meta">
                <span>{String(look.no).padStart(2, "0")} {look.name}</span>
                <span className="look-dots">
                  <i style={{ background: look.bg }} />
                  <i style={{ background: look.ink }} />
                  <i style={{ background: look.accent }} />
                </span>
              </span>
              {themeId === look.id && (
                <span className="look-check" aria-hidden="true">
                  <Check size={15} />
                </span>
              )}
            </button>
          ))}
        </div>
        {themeError && <Notice>{themeError}</Notice>}
      </section>

      <section className="card mp-preview" data-reveal>
        <h2>How your page looks</h2>
        <a className="button button--dark mp-open" href={`/book/${studio.slug}`} target="_blank" rel="noreferrer">
          Open my page
        </a>
      </section>
    </div>
  );
}
