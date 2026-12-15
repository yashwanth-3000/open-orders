"use client";
// The closing call, after Air's: a 600px text column over dashed guides (heading and two buttons) beside the
// dot-drawn tree from the data section, all of it lit, twinkling.

import { Btn, Guides } from "./kit";
import DotTree from "./DotTree";

export default function Cta() {
  return (
    <section className="a-section ct" id="cta" aria-labelledby="ct-title">
      <div className="a-col ct-box">
        <div className="ct-text">
          <Guides at={[100 / 3, 200 / 3]} />
          <h2 className="ct-h2" id="ct-title">Open the<br />buying desk.</h2>
          <div className="ct-btns">
            <Btn href="/review" tone="light" size="small">Open the desk</Btn>
            <Btn href="/math" tone="dark" size="small">Show the math</Btn>
          </div>
        </div>
        <div className="ct-vis">
          <DotTree mode="cta" className="ct-tree" />
        </div>
      </div>
    </section>
  );
}
