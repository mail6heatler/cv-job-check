import "@fontsource-variable/archivo/wdth.css";
import "./fonts.css";
import "./style.css";
import { Component } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";

class Safe extends Component {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(e) { console.error(e); }
  render() { return this.state.broken ? <div className="broken"><h1>Something broke on this page</h1><p>Your files are safe, because nothing was uploaded. Reload to start again.</p><button className="cta" onClick={() => location.reload()}>Reload</button></div> : this.props.children; }
}
createRoot(document.getElementById("app")).render(<Safe><App /></Safe>);
