import type { ReactNode } from "react";
import { Link } from "react-router";

import { COMPANY } from "../../../server/company.ts";
import { PRICES, trialDays } from "../../../server/prices.ts";
import { rupees } from "../api.ts";
import { SitePage } from "./Site.tsx";

const freeDays = () => `${trialDays()} ${trialDays() === 1 ? "day" : "days"}`;

const UPDATED = "28 December 2026";

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Contact() {
  return (
    <Part title="Contact">
      <p>
        Email <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a> or call{" "}
        <a href={`tel:${COMPANY.phone.replaceAll(" ", "")}`}>{COMPANY.phone}</a>.
      </p>
      <p>Ink Convention, Plot C-66, G Block, Bandra Kurla Complex (BKC), Bandra East, Mumbai, Maharashtra 400051, India</p>
      <p>Last updated: {UPDATED}</p>
    </Part>
  );
}

export function Privacy() {
  return (
    <SitePage
      title="Privacy Policy"
      intro="What Ink Convention collects on inkconvention.com and in its apps, why, and what you can do about it."
    >
      <div className="page-text">
        <Part title="What we collect">
          <h3>From tattoo artists</h3>
          <ul>
            <li>Mobile number, email and password. The password is only stored in a scrambled form.</li>
            <li>Studio name, city, address, opening hours, prices, Instagram name and UPI ID.</li>
            <li>Photos and texts on the artist’s page.</li>
            <li>Quotes, bookings, messages and settings.</li>
            <li>Payments for a plan: the amount, the day, Razorpay’s payment number and, for automatic payment, Razorpay’s subscription number. Never a card number or UPI PIN.</li>
            <li>The address of a browser or phone where alerts are turned on.</li>
          </ul>
          <h3>From clients</h3>
          <ul>
            <li>Name and mobile number.</li>
            <li>The tattoo idea, place on the body, size, budget and preferred date.</li>
            <li>Messages and photos sent in the Design Room. This can be a photo of your skin.</li>
            <li>
              The consent form before a tattoo: full name, date of birth, emergency contact, answers
              about your health, and your signature. Only the artist you chose can read it.
            </li>
            <li>A review with stars, if you write one. It is public, with your first name.</li>
            <li>The answer to a design, and the payment reference you type in for a deposit.</li>
          </ul>
          <h3>From everybody</h3>
          <ul>
            <li>Technical information, such as the IP address, browser and time of a visit. We need it to keep the site safe and working.</li>
          </ul>
        </Part>
        <Part title="How we use it">
          <ul>
            <li>To bring a client’s request to the artist they chose.</li>
            <li>To run the chat, designs, quotes, bookings and reminders.</li>
            <li>To check a mobile number or email with a code, and to keep accounts safe.</li>
            <li>To help when you contact us, and to follow the law.</li>
          </ul>
          <p>We do not sell or rent your personal information.</p>
        </Part>
        <Part title="Who can see it">
          <ul>
            <li>An artist’s page is public. Everybody can see its photos, texts and prices. It is also on our “Find an artist” page, unless the artist turns that off in Settings.</li>
            <li>A request goes only to the artist the client chose. Other artists cannot see it.</li>
            <li>A Design Room can be opened by the artist, and by the client with their private link and the last 4 digits of their number. Do not share that link.</li>
            <li>Our team, only when it is needed to run the service or to help you.</li>
            <li>Authorities, when the law requires it.</li>
          </ul>
        </Part>
        <Part title="Companies that help us">
          <p>These get only what they need for their work:</p>
          <ul>
            <li>Hosting and database providers, which store the website and its data.</li>
            <li>Razorpay, which takes the payment when an artist buys a plan.</li>
            <li>
              The company behind the browser or phone, such as Google, Apple, Mozilla, Microsoft or
              Expo, to deliver alerts to artists. An alert has the client’s first name, but not
              what they wrote.
            </li>
            <li>Our email provider, Hostinger, which delivers codes to artists.</li>
            <li>MSG91, which sends and checks OTPs, and hCaptcha, which keeps robots out when an OTP is asked for.</li>
            <li>WhatsApp (Meta) and our messaging provider, for messages on WhatsApp.</li>
            <li>
              An AI provider, when the assistant on an artist’s page uses AI. It then gets the
              question and the information on that public page. Please do not type private
              information there.
            </li>
          </ul>
          <p>Some of these companies may use computers outside India.</p>
        </Part>
        <Part title="WhatsApp messages">
          <p>
            We may send messages about your own request, quote or booking, and to artists about their
            plan. Reply <strong>STOP</strong>{" "}
            to stop automatic messages. An artist can also write to you personally on WhatsApp.
          </p>
        </Part>
        <Part title="Payments">
          <p>
            Deposits go directly from the client to the artist by UPI. We do not hold the money.
            Artists pay for their plan through Razorpay, once or automatically if they turn that on.
            We never ask for a UPI PIN, card PIN or bank password.
          </p>
        </Part>
        <Part title="Cookies">
          <p>
            We use cookies to keep you logged in and to open your Design Room. Your browser also
            keeps your list of chats, so you can find them again. We do not use advertising cookies.
          </p>
        </Part>
        <Part title="How long we keep it">
          <p>
            As long as it is needed for the service, or as long as the law requires. You can ask us
            to delete it earlier. An artist keeps a signed consent form, also when the request itself
            is deleted, until they delete the client. See <Link to="/data-deletion">Data Deletion</Link>.
          </p>
        </Part>
        <Part title="Your rights">
          <p>
            You can ask to see, correct or delete your information, and you can take back your
            consent. Write to us and we will answer.
          </p>
        </Part>
        <Part title="Safety">
          <p>
            The site uses an encrypted connection, scrambled passwords and separate access for each
            studio. No online service can promise complete safety.
          </p>
        </Part>
        <Part title="Under 18">
          <p>Tattoo requests on Ink Convention are only for people of 18 or older.</p>
        </Part>
        <Part title="Changes">
          <p>When this policy changes, the new version is on this page.</p>
        </Part>
        <Contact />
      </div>
    </SitePage>
  );
}

export function DataDeletion() {
  return (
    <SitePage
      title="Data Deletion"
      intro="You can ask us to delete your personal information, including information we got through WhatsApp or Meta."
    >
      <div className="page-text">
        <Part title="How to ask">
          <ol>
            <li>Email <a href={`mailto:${COMPANY.email}?subject=Data%20deletion`}>{COMPANY.email}</a> with the subject “Data deletion”.</li>
            <li>Tell us your name, your mobile number and, if you have one, the artist or studio name.</li>
            <li>Tell us what to delete: everything, or only a part.</li>
            <li>We may send a message to your number to check that the request is really yours.</li>
            <li>We delete the information and tell you when it is done.</li>
          </ol>
        </Part>
        <Part title="What we can delete">
          <ul>
            <li>An artist’s account, page and photos.</li>
            <li>A client’s name, number, requests and bookings.</li>
            <li>Design Room messages, photos and designs.</li>
            <li>Signed consent forms and reviews.</li>
            <li>Information we got through WhatsApp or Meta.</li>
          </ul>
        </Part>
        <Part title="What you can delete yourself">
          <ul>
            <li>Clients can delete the photos they sent in the Design Room.</li>
            <li>Artists can delete photos on their page, a request with its chat, and a client with everything about them.</li>
          </ul>
        </Part>
        <Part title="What we may have to keep">
          <p>
            Some information must be kept for the law, for payments, or to stop fraud and settle a
            dispute. We tell you if that is the case.
          </p>
          <p>
            Messages in WhatsApp itself are kept by WhatsApp and by the people in the chat. Delete
            those in your own WhatsApp account.
          </p>
        </Part>
        <Contact />
      </div>
    </SitePage>
  );
}

export function Refunds() {
  return (
    <SitePage title="Refund Policy" intro={`For the monthly plan (${rupees(PRICES.month)}) and the yearly plan (${rupees(PRICES.year)}) for tattoo artists.`}>
      <div className="page-text">
        <Part title="Before you pay">
          <p>
            Every artist can try everything free for {freeDays()}, without a card. You choose a month or a
            year, and whether you pay once or automatically. We only take money automatically after
            you agree to it in your UPI app or with your card.
          </p>
        </Part>
        <Part title="When you get your money back">
          <ul>
            <li>You paid twice for the same time: the second payment, in full.</li>
            <li>Money left your account, but your plan was not extended: in full, or we extend the plan. You choose.</li>
            <li>You ask within 7 days of your first payment: in full, for any reason.</li>
            <li>An automatic payment was taken after you stopped it: in full.</li>
          </ul>
          <p>In other cases, a month or year that has started is not refunded. Your plan keeps working until its last day.</p>
        </Part>
        <Part title="How to ask">
          <p>
            Email <a href={`mailto:${COMPANY.email}?subject=Refund`}>{COMPANY.email}</a> with your mobile number and the payment number. It
            starts with “pay_” and is under Settings, Your plan.
          </p>
          <p>
            We answer within 3 working days. After we agree, Razorpay sends the money back the way you
            paid. That usually takes 5 to 7 working days.
          </p>
        </Part>
        <Part title="Cancelling">
          <p>
            Automatic payment: open Settings, Your plan, and tap Stop. You can also stop it in your UPI
            app. Nothing more is taken, and you keep the days you paid for.
          </p>
          <p>If you paid once, there is nothing to cancel. The plan ends by itself.</p>
        </Part>
        <Part title="Deposits for a tattoo">
          <p>
            A deposit goes directly from the client to the artist. We never have that money, so only
            the artist can return it.
          </p>
        </Part>
        <Contact />
      </div>
    </SitePage>
  );
}

export function Terms() {
  return (
    <SitePage title="Terms of Service" intro="The rules for using Ink Convention. By using it, you agree to them.">
      <div className="page-text">
        <Part title="What Ink Convention is">
          <p>
            Ink Convention is an online service where tattoo artists show their work and handle
            requests, and where clients contact them. We do not make tattoos ourselves.
          </p>
        </Part>
        <Part title="Your account">
          <p>
            Give correct information and keep your password secret. You are responsible for what
            happens in your account. Clients do not need an account. Their private link opens their
            chat, so they should keep it to themselves.
          </p>
        </Part>
        <Part title="Artists and their pages">
          <p>
            Artists write and manage their own page. We do not promise that every page is correct,
            or that an artist is available or right for you.
          </p>
        </Part>
        <Part title="Requests and bookings">
          <p>
            A request is not an appointment yet. The client and the artist agree on the design,
            place, price, date and time together.
          </p>
        </Part>
        <Part title="Designs on a photo">
          <p>
            A design on a photo is a preview. The real tattoo can look different in size, colour and
            position.
          </p>
        </Part>
        <Part title="Deposits">
          <p>
            A deposit is paid directly to the artist by UPI. The artist decides whether it can be
            returned, so ask before you pay. We do not hold the money and cannot return it.
          </p>
        </Part>
        <Part title="Paid plans">
          <p>
            Artists can use everything free for {freeDays()}. After that, a plan costs {rupees(PRICES.month)} for one month
            or {rupees(PRICES.year)} for one year. You can pay once, and the plan ends by itself.
          </p>
          <p>
            Or you turn on automatic payment. Then Razorpay takes the same amount every month or every
            year, by UPI AutoPay or card, until you stop it under Settings, Your plan. Free days that
            are left are used first. If a payment fails, the bank can try again.
          </p>
          <p>
            When a plan ends, the artist’s page stays online, and the artist can still read
            everything and answer chats. We delete nothing because of that. If the price changes, we
            show the new one before you pay. An automatic payment keeps its price until you agree to a
            new one. See the <Link to="/refund-policy">Refund Policy</Link>.
          </p>
        </Part>
        <Part title="Health and age">
          <p>
            You must be 18 or older to ask for a tattoo. Talk to the artist about allergies, health,
            hygiene and aftercare before the appointment.
          </p>
        </Part>
        <Part title="Consent forms">
          <p>
            We give artists a general form that their clients can sign. It is not legal or medical
            advice. The artist is responsible for its text, for checking the client’s age, and for
            deciding whether a tattoo is safe.
          </p>
        </Part>
        <Part title="Reviews">
          <p>
            Only a client whose tattoo is done can write a review, and it has to be honest. Artists
            can answer it but not remove it. We may hide a review that is false, insulting or illegal.
          </p>
        </Part>
        <Part title="Your photos and texts">
          <p>
            They stay yours. You let us store and show them where the service needs it. Only add
            things you are allowed to use. Artists need their client’s consent before they show a
            photo of a tattoo on their page.
          </p>
        </Part>
        <Part title="What is not allowed">
          <ul>
            <li>False requests, fraud, or pretending to be somebody else.</li>
            <li>Threats, hate, nudity that has nothing to do with a tattoo, or anything illegal.</li>
            <li>Trying to break into the service or to disturb it.</li>
          </ul>
          <p>We may close an account that breaks these rules.</p>
        </Part>
        <Part title="Our name and design">
          <p>
            The name, design and software of Ink Convention are ours. Please ask before you use them
            for a business.
          </p>
        </Part>
        <Part title="Responsibility">
          <p>
            As far as the law allows, we are not responsible for the tattoo itself, or for a
            cancellation, a price or a disagreement between a client and an artist.
          </p>
        </Part>
        <Part title="Changes">
          <p>When these terms change, the new version is on this page.</p>
        </Part>
        <Contact />
      </div>
    </SitePage>
  );
}
