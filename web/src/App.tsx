import { Suspense } from "react";
import { Outlet, Route, Routes } from "react-router";

import { Broken } from "./Broken.tsx";
import { page } from "./load.ts";
import { Loading } from "./Loading.tsx";

/* Every page is a file of its own, so a phone only loads what it shows.
   server/routes/pages.ts knows which file belongs to which address. */
const Cover = page(() => import("./cover/Cover.tsx"));
const FindArtist = page(() => import("./cover/FindArtist.tsx"));
const NotFound = page(() => import("./cover/NotFound.tsx"));
const Contact = page(() => import("./cover/Contact.tsx"));
const About = page(() => import("./cover/About.tsx"));
const legal = () => import("./cover/Legal.tsx");
const Privacy = page(legal, "Privacy");
const DataDeletion = page(legal, "DataDeletion");
const Refunds = page(legal, "Refunds");
const Terms = page(legal, "Terms");
const MyChats = page(() => import("./pages/MyChats.tsx"));
const Admin = page(() => import("./pages/Admin.tsx"));

const Booking = page(() => import("./pages/Booking.tsx"));
const Example = page(() => import("./pages/Example.tsx"));
const rooms = () => import("./pages/Room.tsx");
const ClientRoom = page(rooms, "ClientRoom");
const auth = () => import("./pages/Auth.tsx");
const Login = page(auth, "Login");
const SignUp = page(auth, "SignUp");
const ResetPassword = page(auth, "ResetPassword");

// Behind the login. The other pages load once the first one is there (loadSoon).
const Dashboard = page(() => import("./Dashboard.tsx"), "default", true);
const enquiries = () => import("./pages/Enquiries.tsx");
const Enquiries = page(enquiries, "default", true);
const PickEnquiry = page(enquiries, "PickEnquiry");
const EnquiryPanel = page(enquiries, "EnquiryPanel");
const AddEnquiry = page(() => import("./pages/AddEnquiry.tsx"));
const Inbox = page(() => import("./pages/Inbox.tsx"), "default", true);
const ArtistRoom = page(rooms, "ArtistRoom", true);
const Calendar = page(() => import("./pages/Calendar.tsx"), "default", true);
const MyPage = page(() => import("./pages/MyPage.tsx"), "default", true);
const clients = () => import("./pages/Clients.tsx");
const Clients = page(clients, "default", true);
const ClientPage = page(clients, "ClientPage");
const ConsentPage = page(clients, "ConsentPage");
const Reviews = page(() => import("./pages/Reviews.tsx"), "default", true);
const Automations = page(() => import("./pages/Automations.tsx"), "default", true);
const Stats = page(() => import("./pages/Stats.tsx"), "default", true);
const Billing = page(() => import("./pages/Billing.tsx"));
const Settings = page(() => import("./pages/Settings.tsx"));

export default function App() {
  return (
    <Broken>
      <Routes>
        <Route element={<Suspense fallback={null}><Outlet /></Suspense>}>
          <Route index element={<Cover />} />
          <Route path="/artists" element={<FindArtist />} />
          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/privacy-policy" element={<Privacy />} />
          <Route path="/data-deletion" element={<DataDeletion />} />
          <Route path="/admin/*" element={<Admin />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/refund-policy" element={<Refunds />} />
          <Route path="/my-chats" element={<MyChats />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route element={<Suspense fallback={<Loading />}><Outlet /></Suspense>}>
          <Route path="/book/:slug/:page?" element={<Booking />} />
          <Route path="/example" element={<Example />} />
          <Route path="/room/:token" element={<ClientRoom />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<SignUp />} />
          <Route path="/reset-password" element={<ResetPassword />} />
        </Route>
        <Route element={<Suspense fallback={<Loading />}><Dashboard /></Suspense>}>
          <Route path="/enquiries" element={<Enquiries />}>
            <Route index element={<PickEnquiry />} />
            <Route path="add" element={<AddEnquiry />} />
            <Route path=":id" element={<EnquiryPanel />} />
          </Route>
          <Route path="/inbox/:id?" element={<Inbox />} />
          <Route path="/rooms/:id" element={<ArtistRoom />} />
          <Route path="/clients" element={<Clients />} />
          <Route path="/clients/:id" element={<ClientPage />} />
          <Route path="/consents/:id" element={<ConsentPage />} />
          <Route path="/reviews" element={<Reviews />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/my-page" element={<MyPage />} />
          <Route path="/automations" element={<Automations />} />
          <Route path="/stats" element={<Stats />} />
          <Route path="/billing/:part?" element={<Billing />} />
          <Route path="/settings/:part?" element={<Settings />} />
        </Route>
      </Routes>
    </Broken>
  );
}
