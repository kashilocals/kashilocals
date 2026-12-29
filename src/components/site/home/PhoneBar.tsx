"use client";

import { useEffect, useState } from "react";

// On phones, a "Book a ride" bar appears once the booking card has scrolled out of view above.
// (CSS shows it only below 860px wide.)
export function PhoneBar({ label }: { label: string }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const card = document.getElementById("book");
    if (!card || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((entries) =>
      entries.forEach((e) => setShow(!e.isIntersecting && e.boundingClientRect.top < 0)),
    );
    io.observe(card);
    return () => io.disconnect();
  }, []);

  return (
    <div className={`mbar${show ? " show" : ""}`}>
      <a className="btn" href="#book">
        {label}
      </a>
    </div>
  );
}
