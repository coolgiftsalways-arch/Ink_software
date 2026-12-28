import { ADDRESS, EMAIL, PHONE } from "../../../server/contact.ts";
import { SitePage } from "./Site.tsx";

export default function Contact() {
  return (
    <SitePage title="Contact" intro="A question about your page, a booking or your account? Talk to us.">
      <div className="page-text">
        <section>
          <h2>Email</h2>
          <p><a href={`mailto:${EMAIL}`}>{EMAIL}</a></p>
        </section>
        <section>
          <h2>Phone</h2>
          <p><a href={`tel:${PHONE.replaceAll(" ", "")}`}>{PHONE}</a></p>
        </section>
        <section>
          <h2>Office</h2>
          <p>
            {ADDRESS.streetAddress}, {ADDRESS.addressLocality}, {ADDRESS.addressRegion} {ADDRESS.postalCode}, India
          </p>
        </section>
      </div>
    </SitePage>
  );
}
