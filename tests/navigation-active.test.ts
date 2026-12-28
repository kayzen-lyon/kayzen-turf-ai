import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MobileNav } from "@/components/mobile-nav";

const render = (pathname: string) =>
  renderToStaticMarkup(createElement(PathnameContext.Provider, { value: pathname }, createElement(MobileNav)));

describe("lien actif de la navigation", () => {
  it("l'accueil régénéré par Vercel (« /index ») rend le même HTML que « / »", () => {
    assert.match(render("/"), /aria-current="page"[^>]*href="\/"/);
    assert.equal(render("/index"), render("/"));
  });

  it("les autres pages gardent leur propre lien actif", () => {
    assert.match(render("/pronostics"), /aria-current="page"[^>]*href="\/pronostics"/);
  });
});
