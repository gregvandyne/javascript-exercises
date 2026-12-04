// A deck for the chat's makeDeck tests (tests/unit/make-deck.test.js, make-diagram-browser.test.js).
/** The deck the owner asked for: multiplying fractions, step by step. */
export const FRACTIONS = {
  title: 'Multiplying fractions',
  slides: [
    { layout: 'title', title: 'Multiplying fractions', subtitle: 'Grade 5: a step by step guide', notes: 'Today we multiply a fraction by a fraction.' },
    { layout: 'idea', title: 'The big idea', text: 'To multiply fractions, multiply the tops, then multiply the bottoms.' },
    { layout: 'diagram', title: 'Half of three quarters', caption: '1/2 of 3/4 is 3/8', diagram: { type: 'fraction', label: '1/2 of 3/4', rows: [{ label: '3/4', cuts: 4, shaded: 3 }, { label: '3/8', cuts: 8, shaded: 3 }] } },
    { layout: 'example', title: 'Worked example', problem: '2/3 × 4/5', steps: ['Multiply the tops: 2 × 4 = 8', 'Multiply the bottoms: 3 × 5 = 15', 'Simplify if you can: 8/15 is already simplest'], answer: '8/15' },
    { layout: 'turn', title: 'Your turn', prompt: 'Multiply and simplify.', items: ['1/2 × 1/3', '3/4 × 2/5', '2/3 × 3/7', '5/6 × 3/10'] },
    { layout: 'words', title: 'Key words', words: [{ word: 'numerator', means: 'the top number of a fraction' }, { word: 'denominator', means: 'the bottom number of a fraction' }] },
    { layout: 'summary', title: 'Remember', points: ['Tops times tops', 'Bottoms times bottoms', 'Simplify at the end'] },
    { layout: 'check', title: 'Exit check', items: ['What is 1/4 × 2/3?', 'Why is 1/2 × 1/2 less than 1/2?'] },
    { layout: 'idea', text: 'Well done!' },
  ],
};
