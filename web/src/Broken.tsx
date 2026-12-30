import { Component, type ReactNode } from "react";

/* Instead of an empty screen, for example when the internet is gone. */
export class Broken extends Component<{ children: ReactNode }> {
  state = { isBroken: false };

  static getDerivedStateFromError = () => ({ isBroken: true });

  render() {
    if (!this.state.isBroken) return this.props.children;
    return (
      <div className="message" role="alert">
        <h1>This page didn’t open</h1>
        <p>Check your internet and try again.</p>
        <button type="button" className="button button--dark" onClick={() => location.reload()}>Try again</button>
      </div>
    );
  }
}
