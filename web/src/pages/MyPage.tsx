import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Eye, ImagePlus, Plus, Save, Trash2, X } from "lucide-react";

import { api, type ArtistSlots, type Photo, type PortfolioDetails, type Studio } from "../api.ts";
import { useStudio } from "../App.tsx";
import { PhotoError, photoUrl, preparePhoto } from "../photo.ts";
import { TATTOO_THEMES } from "../../../server/tattooThemes.ts";
import { Button, Field, Loading, Notice, useReveal } from "../ui.tsx";
import { ShareLink } from "./Settings.tsx";
import { DEFAULT_THEME, FILTERS, THEMES } from "../themes.ts";
import "../Style/mypage.css";

type Award = { title: string; year: string };
type Question = { question: string; answer: string };

interface Portfolio {
  details: PortfolioDetails & {
    showAddress: boolean;
    heroTitle: string;
    heroText: string;
    contactPhone: string;
    contactEmail: string;
    awards: Award[];
  };
  photos: Photo[];
  profilePhotoId: string | null;
  slots: ArtistSlots;
  styleImages: Record<string, string>;
  allStyles: string[];
  maxPhotos: number;
}

/* Everything the artist types. Saved together by the one Save changes button. */
interface Draft {
  heroTitle: string;
  heroText: string;
  bio: string;
  startedYear: string;
  startingPrice: string;
  styles: string[];
  awards: Award[];
  contactPhone: string;
  contactEmail: string;
  instagram: string;
  hours: string;
  showAddress: boolean;
  questions: Question[];
}

/* The single pictures on the Dark Luxury page. Each artist's own images replace the defaults. */
const IMAGE_SLOTS = [
  { kind: "hero", title: "Hero angel statue", hint: "Shown big at the top of your page." },
  { kind: "profile", title: "About portrait", hint: "The portrait beside your About text." },
  { kind: "contact", title: "Booking picture", hint: "Shown only beside the booking form on your website. Empty means no picture there." },
  { kind: "logo", title: "Winged logo", hint: "Shown in the navigation bar. Best as a JPG." },
] as const;

const STEPS = [
  { title: "Profile", hint: "Name, hero and intro" },
  { title: "My Work", hint: "Upload and arrange photos" },
  { title: "About Me", hint: "Bio, experience and awards" },
  { title: "Contact", hint: "Phone, email and address" },
  { title: "Website Design", hint: "Choose from 20 looks" },
];

function toDraft(portfolio: Portfolio): Draft {
  const { details } = portfolio;
  return {
    heroTitle: details.heroTitle,
    heroText: details.heroText,
    bio: details.bio,
    startedYear: details.startedYear ? String(details.startedYear) : "",
    startingPrice: details.startingPricePaise ? String(details.startingPricePaise / 100) : "",
    styles: details.styles,
    awards: details.awards,
    contactPhone: details.contactPhone,
    contactEmail: details.contactEmail,
    instagram: details.instagram,
    hours: details.hours,
    showAddress: details.showAddress,
    questions: details.questions,
  };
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
      {isFirst && <span className="cover">Hero</span>}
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


export default function MyPage() {
  const { studio, setStudio } = useStudio();
  const [portfolio, setPortfolio] = useState<Portfolio>();
  const [draft, setDraft] = useState<Draft>();
  const [baseline, setBaseline] = useState<Draft>();
  const [themeId, setThemeId] = useState(studio.theme || DEFAULT_THEME.id);
  const [filter, setFilter] = useState<string>("All");
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const scope = useReveal<HTMLDivElement>(Boolean(portfolio));

  useEffect(() => {
    document.title = "My page | Ink Studio";
    api<Portfolio>("/portfolio")
      .then((loaded) => {
        const fresh = toDraft(loaded);
        setPortfolio(loaded);
        setDraft(fresh);
        setBaseline(fresh);
      })
      .catch((loadError: Error) => setError(loadError.message));
  }, []);

  const dirty = Boolean(draft && baseline) && JSON.stringify(draft) !== JSON.stringify(baseline);

  // Warn before the browser tab closes or reloads with unsaved changes.
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!portfolio || !draft) return error ? <Notice>{error}</Notice> : <Loading />;

  const { photos, allStyles, maxPhotos } = portfolio;
  const change = (values: Partial<Draft>) => {
    setDraft((old) => (old ? { ...old, ...values } : old));
    setMessage("");
  };

  /* A chosen design is saved at once, so the public page shows it right away. */
  async function chooseTheme(id: string) {
    const previous = themeId;
    setThemeId(id);
    setMessage("");
    setError("");
    try {
      const saved = await api<{ studio: Studio }>("/studio/theme", { method: "PUT", body: { theme: id } });
      setStudio(saved.studio);
      setMessage("Website design updated. Your public page now uses it.");
    } catch (themeError) {
      setThemeId(previous);
      setError((themeError as Error).message);
    }
  }

  /* Photos are saved on the server as soon as they change. */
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
        setPortfolio(await api<Portfolio>("/portfolio/photos", { method: "POST", body: { ...photo, kind } }));
      } catch (uploadError) {
        const { message: text } = uploadError as Error;
        if (!(uploadError instanceof PhotoError)) {
          problems.push(text);
          break; // No connection, or the page is full. The rest would fail too.
        }
        problems.push(`${file.name} ${text}`);
      }
    }
    setBusy("");
    setError(problems.join(" "));
  }

  /* Saves one single picture on the page, such as the hero or the logo. */
  async function setSlot(kind: (typeof IMAGE_SLOTS)[number]["kind"], file: File) {
    setBusy("Saving image");
    setError("");
    try {
      const photo = await preparePhoto(file, kind === "hero" || kind === "logo");
      setPortfolio(await api<Portfolio>("/portfolio/photos", { method: "POST", body: { ...photo, kind } }));
    } catch (slotError) {
      setError((slotError as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function setStyleImage(styleId: string, file: File) {
    setBusy("Saving image");
    setError("");
    try {
      const photo = await preparePhoto(file);
      setPortfolio(await api<Portfolio>("/portfolio/photos", { method: "POST", body: { ...photo, kind: "style", style: styleId } }));
    } catch (styleError) {
      setError((styleError as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function removeStyleImage(styleId: string) {
    if (!window.confirm("Remove this style picture from your website?")) return;
    setBusy("Removing");
    setError("");
    try {
      setPortfolio(await api<Portfolio>(`/portfolio/style-images/${styleId}`, { method: "DELETE" }));
    } catch (styleError) {
      setError((styleError as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function removeSlot(kind: (typeof IMAGE_SLOTS)[number]["kind"]) {
    if (!window.confirm("Remove this image from your website?")) return;
    setBusy("Removing");
    setError("");
    try {
      setPortfolio(await api<Portfolio>(`/portfolio/slots/${kind}`, { method: "DELETE" }));
    } catch (slotError) {
      setError((slotError as Error).message);
    } finally {
      setBusy("");
    }
  }

  function makeHero(index: number) {
    const ids = photos.map((photo) => photo.id);
    const [picked] = ids.splice(index, 1);
    ids.unshift(picked!);
    void run("Saving", () => api("/portfolio/photos/order", { method: "PUT", body: { ids } }));
  }

  function move(index: number, stepBy: number) {
    const ids = photos.map((photo) => photo.id);
    [ids[index], ids[index + stepBy]] = [ids[index + stepBy]!, ids[index]!];
    void run("Moving", () => api("/portfolio/photos/order", { method: "PUT", body: { ids } }));
  }

  /* The one Save changes button: text, contact, awards and the look. */
  async function saveAll() {
    if (!draft) return;
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const fresh = await api<Portfolio>("/portfolio", {
        method: "PUT",
        body: {
          bio: draft.bio,
          styles: draft.styles,
          startedYear: draft.startedYear ? Number(draft.startedYear) : null,
          startingPrice: draft.startingPrice ? Number(draft.startingPrice) : null,
          instagram: draft.instagram,
          hours: draft.hours,
          showAddress: draft.showAddress,
          questions: draft.questions,
          heroTitle: draft.heroTitle,
          heroText: draft.heroText,
          contactPhone: draft.contactPhone,
          contactEmail: draft.contactEmail,
          awards: draft.awards,
        },
      });
      const next = toDraft(fresh);
      setPortfolio(fresh);
      setDraft(next);
      setBaseline(next);
      setMessage("Saved. Your page is up to date.");
    } catch (saveError) {
      setError((saveError as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const doneWork = photos.length >= 3;
  const doneProfile = Boolean(portfolio.slots.hero) || draft.heroTitle.trim() !== "";
  const doneAbout = draft.bio.trim() !== "";
  const doneContact = draft.contactPhone.trim() !== "" || draft.contactEmail.trim() !== "";
  const doneDesign = Boolean(themeId);
  const doneFlags = [doneProfile, doneWork, doneAbout, doneContact, doneDesign];
  const doneCount = doneFlags.filter(Boolean).length;
  const percent = Math.round((doneCount / STEPS.length) * 100);

  function profilePanel() {
    return (
      <section className="card mp-panel" aria-labelledby="step-profile">
        <h2 id="step-profile">Profile</h2>
        <p className="mp-note">Your name is {studio.name}. You can change it in Settings.</p>
        <Field label="Hero heading" hint="Shown big on your page. Leave empty to use your studio name." maxLength={60} placeholder={studio.name} value={draft!.heroTitle} onChange={(event) => change({ heroTitle: event.target.value })} />
        <Field label="Hero description">
          {(props) => (
            <textarea {...props} rows={3} maxLength={300} value={draft!.heroText} placeholder="A line about your style and studio" onChange={(event) => change({ heroText: event.target.value })} />
          )}
        </Field>
        <div className="mp-slots">
          {IMAGE_SLOTS.map((slot) => {
            const id = portfolio?.slots[slot.kind] ?? null;
            return (
              <div key={slot.kind} className="mp-slot">
                <strong>{slot.title}</strong>
                <small>{slot.hint}</small>
                <div className="mp-slot-frame">
                  {id ? <img src={photoUrl(studio.slug, id, "large")} alt="" /> : <span>No image yet</span>}
                </div>
                <div className="mp-slot-actions">
                  <PickPhotos
                    label={id ? "Replace" : "Add image"}
                    busy={Boolean(busy)}
                    onPick={(files) => {
                      if (files[0]) void setSlot(slot.kind, files[0]);
                    }}
                  />
                  {id && (
                    <Button kind="light" busy={Boolean(busy)} onClick={() => void removeSlot(slot.kind)}>
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <h3 className="mp-subhead">Tattoo style pictures</h3>
        <p className="mp-note">One picture for each style on the booking page. Customers see these when they pick a style. Styles without a picture show their name only.</p>
        <div className="mp-style-grid">
          {TATTOO_THEMES.map((item) => {
            const id = portfolio?.styleImages?.[item.id] ?? null;
            return (
              <div key={item.id} className="mp-slot">
                <strong>{item.title}</strong>
                <div className="mp-slot-frame">
                  {id ? <img src={photoUrl(studio.slug, id, "large")} alt="" /> : <span>No picture yet</span>}
                </div>
                <div className="mp-slot-actions">
                  <PickPhotos
                    label={id ? "Replace" : "Add picture"}
                    busy={Boolean(busy)}
                    onPick={(files) => {
                      if (files[0]) void setStyleImage(item.id, files[0]);
                    }}
                  />
                  {id && (
                    <Button kind="light" busy={Boolean(busy)} onClick={() => void removeStyleImage(item.id)}>
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  function workPanel() {
    return (
      <section className="card mp-panel" id="my-work" aria-labelledby="step-work">
        <h2 id="step-work">My Work</h2>
        <p className="mp-note">Only add tattoos you made, and photos your client agreed to share. Photos save as soon as you add or change them.</p>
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
                onMove={(stepBy) => move(index, stepBy)}
                onHero={() => makeHero(index)}
                onChange={(values) => void run("Saving", () => api(`/portfolio/photos/${photo.id}`, { method: "PATCH", body: values }))}
                onDelete={() => {
                  if (!window.confirm("Delete this photo from your page?")) return;
                  void run("Deleting", () => api(`/portfolio/photos/${photo.id}`, { method: "DELETE" }));
                }}
              />
            ))}
          </ul>
        )}
      </section>
    );
  }

  function aboutPanel() {
    const d = draft!;
    return (
      <section className="card mp-panel" id="about-me" aria-labelledby="step-about">
        <h2 id="step-about">About Me</h2>
        <div className="mp-slot mp-about-image">
          <strong>About portrait</strong>
          <small>The picture beside your About text on your website. It's the same picture as in Profile.</small>
          <div className="mp-slot-frame">
            {portfolio?.slots.profile ? <img src={photoUrl(studio.slug, portfolio.slots.profile, "large")} alt="" /> : <span>No image yet</span>}
          </div>
          <div className="mp-slot-actions">
            <PickPhotos
              label={portfolio?.slots.profile ? "Replace" : "Add image"}
              busy={Boolean(busy)}
              onPick={(files) => {
                if (files[0]) void setSlot("profile", files[0]);
              }}
            />
            {portfolio?.slots.profile && (
              <Button kind="light" busy={Boolean(busy)} onClick={() => void removeSlot("profile")}>
                Remove
              </Button>
            )}
          </div>
        </div>
        <Field label="About you">
          {(props) => (
            <textarea {...props} rows={5} maxLength={1200} value={d.bio} placeholder="How you started, what you love to tattoo, what a client can expect" onChange={(event) => change({ bio: event.target.value })} />
          )}
        </Field>
        <div className="pair">
          <Field label="Tattooing since" type="number" inputMode="numeric" placeholder="2018" min={1950} max={new Date().getFullYear()} value={d.startedYear} onChange={(event) => change({ startedYear: event.target.value })} />
          <Field label="Prices start at ₹" type="number" inputMode="numeric" placeholder="3000" min={1} max={1_000_000} value={d.startingPrice} onChange={(event) => change({ startingPrice: event.target.value })} />
        </div>
        <fieldset className="choices">
          <legend>Your styles (up to 8)</legend>
          {allStyles.map((style) => {
            const chosen = d.styles.includes(style);
            return (
              <button
                key={style}
                type="button"
                aria-pressed={chosen}
                disabled={!chosen && d.styles.length >= 8}
                onClick={() => change({ styles: chosen ? d.styles.filter((item) => item !== style) : [...d.styles, style] })}
              >
                {style}
              </button>
            );
          })}
        </fieldset>
        <fieldset className="choices">
          <legend>Awards (up to 6)</legend>
          <small>Add the award name and year. Leave the list empty to hide the awards section.</small>
          {d.awards.map((award, index) => {
            const edit = (values: Partial<Award>) => change({ awards: d.awards.map((old, at) => (at === index ? { ...old, ...values } : old)) });
            return (
              <div key={index} className="mp-award">
                <Field label={`Award ${index + 1}`} placeholder="Best Realism Tattoo" maxLength={80} value={award.title} onChange={(event) => edit({ title: event.target.value })} />
                <Field label="Year" placeholder="2025" maxLength={10} value={award.year} onChange={(event) => edit({ year: event.target.value })} />
                <button type="button" className="link" aria-label={`Remove award ${index + 1}`} onClick={() => change({ awards: d.awards.filter((_, at) => at !== index) })}>
                  <X size={16} aria-hidden="true" /> Remove
                </button>
              </div>
            );
          })}
          {d.awards.length < 6 && (
            <Button kind="light" onClick={() => change({ awards: [...d.awards, { title: "", year: "" }] })}>
              <Plus size={16} aria-hidden="true" /> Add an award
            </Button>
          )}
        </fieldset>
        <fieldset className="choices questions">
          <legend>Your own questions for the chat</legend>
          <small>Your page has a chat with quick answers about prices, booking, pain and healing. Add what else clients often ask you.</small>
          {d.questions.map((item, index) => {
            const edit = (values: Partial<Question>) => change({ questions: d.questions.map((old, at) => (at === index ? { ...old, ...values } : old)) });
            return (
              <div key={index}>
                <Field label={`Question ${index + 1}`} placeholder="Do I pay a deposit?" maxLength={80} required value={item.question} onChange={(event) => edit({ question: event.target.value })} />
                <Field label="Answer">
                  {(props) => (
                    <textarea {...props} rows={2} maxLength={400} required value={item.answer} onChange={(event) => edit({ answer: event.target.value })} />
                  )}
                </Field>
                <button type="button" className="link" onClick={() => change({ questions: d.questions.filter((_, at) => at !== index) })}>
                  Remove question {index + 1}
                </button>
              </div>
            );
          })}
          {d.questions.length < 6 && (
            <Button kind="light" onClick={() => change({ questions: [...d.questions, { question: "", answer: "" }] })}>
              Add a question
            </Button>
          )}
        </fieldset>
      </section>
    );
  }

  function contactPanel() {
    const d = draft!;
    return (
      <section className="card mp-panel" aria-labelledby="step-contact">
        <h2 id="step-contact">Contact</h2>
        <div className="mp-slot mp-about-image">
          <strong>Booking picture</strong>
          <small>Shown only beside the booking form on your website. Empty means no picture there.</small>
          <div className="mp-slot-frame">
            {portfolio?.slots.contact ? <img src={photoUrl(studio.slug, portfolio.slots.contact, "large")} alt="" /> : <span>No image yet</span>}
          </div>
          <div className="mp-slot-actions">
            <PickPhotos
              label={portfolio?.slots.contact ? "Replace" : "Add image"}
              busy={Boolean(busy)}
              onPick={(files) => {
                if (files[0]) void setSlot("contact", files[0]);
              }}
            />
            {portfolio?.slots.contact && (
              <Button kind="light" busy={Boolean(busy)} onClick={() => void removeSlot("contact")}>
                Remove
              </Button>
            )}
          </div>
        </div>
        <p className="mp-note">The phone number here is public. Your login number stays private.</p>
        <Field label="Business phone" placeholder="+91 98765 43210" maxLength={20} value={d.contactPhone} onChange={(event) => change({ contactPhone: event.target.value })} />
        <Field label="Email" placeholder="studio@example.com" maxLength={120} value={d.contactEmail} onChange={(event) => change({ contactEmail: event.target.value })} />
        <Field label="Instagram" placeholder="@yourname" maxLength={120} value={d.instagram} onChange={(event) => change({ instagram: event.target.value })} />
        <Field label="Opening hours" placeholder="Tuesday to Sunday, 11 am to 8 pm" maxLength={200} value={d.hours} onChange={(event) => change({ hours: event.target.value })} />
        <label className="check">
          <input type="checkbox" checked={d.showAddress} onChange={(event) => change({ showAddress: event.target.checked })} />
          Show my studio address to everybody
        </label>
        <p className="mp-note">
          Studio address: {studio.address || "not added yet"}. Edit it in Settings.
        </p>
        {d.showAddress && !studio.address && <p className="tip">Add your address in Settings first.</p>}
      </section>
    );
  }

  function designPanel() {
    const selected = THEMES.find((look) => look.id === themeId) ?? DEFAULT_THEME;
    return (
      <section className="card mp-panel" id="website-look" aria-labelledby="step-design">
        <h2 id="step-design">Website Design</h2>
        <p className="mp-note">Pick a design. Your photos, text and contact details stay the same.</p>
        <div className="mp-design-preview">
          <img src={`/looks/look-${String(selected.no).padStart(2, "0")}.jpg`} alt="" />
          <div>
            <strong>{String(selected.no).padStart(2, "0")} {selected.name}</strong>
            <span className="mp-badge">Active</span>
          </div>
        </div>
        <div className="theme-filters" role="group" aria-label="Filter looks">
          {FILTERS.map((item) => (
            <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>
              {item}
            </button>
          ))}
        </div>
        <div className="mp-theme-grid">
          {THEMES.slice(0, 10).filter((look) => filter === "All" || look.categories.includes(filter)).map((look) => {
            const active = themeId === look.id;
            return (
              <div key={look.id} className={`mp-theme ${active ? "is-active" : ""}`}>
                <div className="mp-theme-media">
                  <img src={`/looks/look-${String(look.no).padStart(2, "0")}.jpg`} alt="" loading="lazy" />
                  <a className="mp-preview-link" href={`/book/${encodeURIComponent(studio.slug)}?look=${look.id}`} target="_blank" rel="noreferrer" aria-label="Preview full website" title="Preview full website">
                    <Eye size={18} aria-hidden="true" />
                  </a>
                </div>
                <span className="mp-theme-name">{String(look.no).padStart(2, "0")} {look.name}</span>
                {active ? (
                  <span className="mp-badge">Active</span>
                ) : (
                  <button type="button" className="button" onClick={() => void chooseTheme(look.id)}>
                    Select theme
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <div className="settings mypage mp-shell" ref={scope}>
      <header className="mp-top">
        <div>
          <h1>My page</h1>
          <p className="intro">{studio.name} · {studio.city}</p>
        </div>
        <div className="mp-meter" aria-label={`Website ${percent}% complete`}>
          <strong>{percent}%</strong>
          <progress max={STEPS.length} value={doneCount} />
          <span>complete</span>
        </div>
        <ShareLink slug={studio.slug} />
        <a className="button" href={`/book/${studio.slug}`} target="_blank" rel="noreferrer">
          <Eye size={16} aria-hidden="true" /> Preview website
        </a>
        <button type="button" className="mp-save" disabled={!dirty || saving} onClick={() => void saveAll()}>
          <Save size={16} aria-hidden="true" /> {saving ? "Saving…" : "Save changes"}
        </button>
      </header>

      {dirty && <p className="mp-banner" role="status">You have unsaved changes. Click Save changes to publish them.</p>}
      <Notice good>{message}</Notice>
      <Notice>{error}</Notice>

      <div className="mp-layout">
        <nav className="mp-steps" aria-label="My page steps">
          {STEPS.map((item, index) => (
            <button
              key={item.title}
              type="button"
              className={`${index === step ? "is-current" : ""} ${doneFlags[index] ? "is-done" : ""}`}
              aria-current={index === step ? "step" : undefined}
              onClick={() => setStep(index)}
            >
              <span className="mp-no">{String(index + 1).padStart(2, "0")}</span>
              <span>
                <strong>{item.title}</strong>
                <small>{item.hint}</small>
              </span>
              {doneFlags[index] && <Check size={16} aria-label="done" />}
            </button>
          ))}
        </nav>

        <div className="mp-content">
          {step === 0 && profilePanel()}
          {step === 1 && workPanel()}
          {step === 2 && aboutPanel()}
          {step === 3 && contactPanel()}
          {step === 4 && designPanel()}
          <div className="mp-stepnav">
            <Button kind="light" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
            <Button kind="light" disabled={step === STEPS.length - 1} onClick={() => setStep(step + 1)}>Next</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
