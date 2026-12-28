import { COMPANY } from "../../../server/company.ts";
import { SitePage } from "./Site.tsx";

export default function Contact() {
  const { email, phone, whatsapp, street, city, region, postcode } = COMPANY;
  return (
    <SitePage title="Contact" intro="A question about your page, a booking or your account? Write or call us.">
      <section>
        <ul className="page-cards page-cards--three">
          <li><h2>Email</h2><p><a href={`mailto:${email}`}>{email}</a></p></li>
          <li><h2>Phone</h2><p><a href={`tel:${phone.replaceAll(" ", "")}`}>{phone}</a></p></li>
          <li><h2>WhatsApp</h2><p><a href={whatsapp} target="_blank" rel="noreferrer">Send us a message</a></p></li>
        </ul>
      </section>
      <section>
        <h2>Office</h2>
        <address>
          Ink Convention<br />
          {street}<br />
          {city}, {region} {postcode}, India
        </address>
      </section>
    </SitePage>
  );
}
