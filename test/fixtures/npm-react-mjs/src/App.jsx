import React from "react";
import { useState } from "react";

export default function App({ title }) {
  const unused = 1;
  const [n] = useState(0);
  return (
    <div onClick={() => {}}>
      <img src="/x.png" />
      <h1>{title}</h1>
      <a>{n}</a>
    </div>
  );
}
