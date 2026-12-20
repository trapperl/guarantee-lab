# Traveling library

Three partner libraries contribute short title lists. Filing ignores leading
definite articles. Card and label layouts use the words of the filing title.
The portable catalogue uses a restricted alphabet so the same keys can be
printed on the van's label machine.

A body has 1–8 words. Each word contains 1–16 ASCII letters, with single
spaces between words. A body never starts with a separate definite article
in its own language. The supported articles are le, la, les in French (fr),
il, lo, la, i, gli, le in Italian (it), and el, la, els, les in Catalan (ca).
The elided form in all three is L followed by a straight or right single
quotation mark, joined directly to the body. Case is immaterial.

* The filing service takes a body with an optional separate or elided
  article, and a language code. Printed keys are lower case.
* French drawer cards store the body first. Append a comma, a space and the
  capitalized article when present. Use a bare L for an elided article.
* Italian stock rows are [accession, prefix, words]. Accessions are distinct
  integers from 1 to 99999, prefix is an upper-case article, L or an empty
  string, and words is a list of the body's words in order. Runs have 1–20
  rows. The label comparison takes one shared prefix and two word lists.
* Catalan exchange records are [article, body]. Codes 0 through 5 mean no
  article, El, La, Els, Les and elided L respectively. Cached titles are
  lists of 0–30 lowercase filing keys. A topic is one lower-case body word.
