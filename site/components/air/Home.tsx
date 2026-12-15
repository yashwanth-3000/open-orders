"use client";
// The home page, in the order and on the measurements of the Air template: hero, supplier strip, then the
// sections parted by hatched bands. Everything it shows comes from the snapshot of the contest dataset the
// page was built with (lib/snapshot.json); a reader signed in to the desk gets the figures read again.

import { MotionConfig } from "motion/react";
import Header from "./Header";
import Hero, { Logos } from "./Hero";
import Features from "./Features";
import Process from "./Process";
import Results from "./Results";
import Trust from "./Trust";
import Decisions from "./Decisions";
import Data from "./Data";
import Calls from "./Calls";
import Pages from "./Pages";
import Faq from "./Faq";
import Cta from "./Cta";
import Footer from "./Footer";
import { Band } from "./kit";

export default function Home() {
  return (
    <MotionConfig reducedMotion="user">
      <div className="air">
        <a className="a-sr" href="#features">Skip to the features</a>
        <Header />
        <main>
          <Hero />
          <Logos />
          <Band /><Features />
          <Band /><Process />
          <Band /><Results />
          <Trust />
          <Band /><Decisions />
          <Band /><Data />
          <Calls />
          <Band /><Pages />
          <Band /><Faq /><Band />
          <Cta />
        </main>
        <Footer />
      </div>
    </MotionConfig>
  );
}
