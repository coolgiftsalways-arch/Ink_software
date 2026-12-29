import { Link } from "react-router";

import { Icon, SitePage } from "./Site.tsx";

export default function NotFound() {
  return (
    <SitePage title="Page not found" intro="This page doesn’t exist, or it has moved. Check the link, or go on from here.">
      <div className="front-actions">
        <Link className="is-dark" to="/">Go to the homepage <Icon name="right" /></Link>
        <Link to="/artists">Find an artist <Icon name="right" /></Link>
        <Link to="/my-chats">Client? Open my chats <Icon name="right" /></Link>
      </div>
    </SitePage>
  );
}
