"use client";

import React from "react";

const URL_RE = /(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi;

export function MessageText({ text }: { text?: string | null }) {
  if (!text) return null;
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((part, index) => {
        const isUrl = /^(https?:\/\/|www\.)/i.test(part);
        if (!isUrl) return <React.Fragment key={`${part}-${index}`}>{part}</React.Fragment>;
        const href = part.startsWith("www.") ? `https://${part}` : part;
        const trailing = href.match(/[.,!?;:]+$/)?.[0] ?? "";
        const cleanHref = trailing ? href.slice(0, -trailing.length) : href;
        return (
          <React.Fragment key={`${part}-${index}`}>
            <a href={cleanHref} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:opacity-80">
              {cleanHref}
            </a>
            {trailing}
          </React.Fragment>
        );
      })}
    </>
  );
}
