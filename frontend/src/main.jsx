import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App.jsx";
import "./index.css";
// React, take control of the root box"
ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);

// BrowserRouter : 
// 	Watches the address bar so different URLs can show different pages


// <App /> :
// 	The main component that holds all the pages


// import "./index.css"
// Loads the global styles: Tailwind, the font, smooth scrolling


// <React.StrictMode>
//Only active during development; warns about mistakes