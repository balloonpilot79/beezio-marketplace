import { describe,it,expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import DealImageCredit from './DealImageCredit';
import { readFileSync } from 'node:fs';

describe('compact deal photo attribution',()=>{
 it('keeps the author, modification and linked license accessible under a single closed credit control',()=>{
 const html=renderToStaticMarkup(<DealImageCredit source="https://example.com/source" credit="Applebees Restaurant LLC · resized and white-padded · CC BY-SA 4.0" license="https://creativecommons.org/licenses/by-sa/4.0/" licenseLabel="CC BY-SA 4.0" kind="Logo"/>);
 expect(html).toContain('<details><summary>Image credit</summary>');
 expect(html).not.toContain('<details open');
 expect(html).toContain('Applebees Restaurant LLC · resized and white-padded');
 expect(html).toContain('https://example.com/source');
 expect(html).toContain('https://creativecommons.org/licenses/by-sa/4.0/');
 expect(html.match(/CC BY-SA 4\.0/g)).toHaveLength(1);
 });
 it('keeps full required attribution in shadow-card sharing and small disclosure sizing in both renderers',()=>{
 const css=readFileSync(new URL('./dealImageCredit.css',import.meta.url),'utf8');
 const shadow=readFileSync(new URL('./mainStreetApproved.css',import.meta.url),'utf8');
 expect(css).toMatch(/summary\s*\{[^}]*min-height:24px!important/);
 expect(css).toMatch(/font-size:10px!important/);expect(shadow).toContain(css.trim());
 const town=readFileSync(new URL('./daytonaMarket.js',import.meta.url),'utf8');expect(town).toContain('figcaption .bz-credit-full');expect(town).toContain('<summary>Image credit</summary>');
 });
});
