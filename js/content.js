/* content.js: the practice document and the questions each level uses. */
(function (root) {
  'use strict';

  /**
   * Your donation page, e.g. 'https://buymeacoffee.com/your-name'. Must start with https://.
   * Leave empty to hide the button everywhere.
   */
  const SUPPORT = { url: 'https://buymeacoffee.com/shivam221', label: 'Buy me a coffee' };

  /** The project's GitHub page, where visitors can star it. Leave url empty to hide the button. */
  const REPO = { url: 'https://github.com/Shivammm77/learnRag', label: 'Star on GitHub' };

  const HANDBOOK = `Kettle & Kite staff handbook

Opening hours. We open at 7:00 am on weekdays and 8:00 am on Saturdays. On Sundays we open at 9:00 am and close early, at 3:00 pm, so the team can deep-clean the kitchen. On weekdays and Saturdays we close at 6:30 pm.

Staff discount. Everyone on the team gets 40% off food and drinks, on shift or off. Family members get 15% when they visit with you. The discount does not cover bags of coffee beans.

Breaks. A shift of six hours or more includes one paid 30-minute break. Take it after your second hour and before your fifth. Tell the shift lead before you go.

The espresso machine. Our machine is called Big Bertha. If the screen shows error E4, the water tank is too low. Refill the tank to the MAX line, then hold the power button for five seconds to restart. If E4 comes back within an hour, call Leon in maintenance on extension 42. Never open the side panel yourself.

Wi-Fi. The guest network is KettleKite-Guest and its password is printed on every receipt. The staff network is KK-Back and the password is flatwhite2026. Never share the staff password with guests.

Swapping shifts. Post the shift you want to swap in the team chat at least 48 hours ahead. A swap counts only after the shift lead approves it in the rota app.

Lost property. Put anything a guest leaves behind in the blue box under the till, with the date on a sticky note. We keep items for 30 days, then donate them.

Allergies. If a guest asks about allergens, show them the allergen folder by the till. Never guess. Our almond croissants are made in a kitchen that also handles sesame.

Payday. You are paid on the last Friday of each month. Payslips arrive by email the day before.

Holidays. Full-time staff get 25 days of paid holiday a year, plus public holidays. Ask for time off at least two weeks ahead in the rota app.

Closing up. The last person out switches off Big Bertha, moves the milk into the cold room, sets the alarm with code 2741 and locks both doors.`;

  /** The sentence range the chunking puzzle wants kept in one piece. */
  const E4_START = HANDBOOK.indexOf('If the screen shows error E4');
  const E4_END = HANDBOOK.indexOf('Never open the side panel yourself.') + 'Never open the side panel yourself.'.length;

  /** Questions for level 1. `example` is a typical closed-book reply, shown only when no key is set. */
  const CLOSED_BOOK = [
    {
      q: 'When does the café close on Sundays?',
      answerHint: 'On Sundays',
      truth: 'On Sundays we open at 9:00 am and close early, at 3:00 pm.',
      example: 'Most cafés close between 4 and 6 pm on Sundays. I\u2019d check Kettle & Kite\u2019s website or Google listing for exact hours.',
    },
    {
      q: 'The espresso machine shows error E4. What do I do?',
      answerHint: 'Refill the tank',
      truth: 'Refill the tank to the MAX line, then hold the power button for five seconds to restart.',
      example: 'E4 usually means a pressure or heating fault. Turn the machine off, let it cool for 30 minutes, then check the group head for blockages.',
    },
    {
      q: 'What is the staff Wi-Fi password?',
      answerHint: 'flatwhite2026',
      truth: 'The staff network is KK-Back and the password is flatwhite2026.',
      example: 'I don\u2019t have access to Kettle & Kite\u2019s Wi-Fi password. Ask your manager.',
    },
    {
      q: 'When is payday?',
      answerHint: 'last Friday',
      truth: 'You are paid on the last Friday of each month. Payslips arrive by email the day before.',
      example: 'Many caf\u00e9s pay every two weeks or on the last working day of the month. Check your contract or ask your manager.',
    },
    {
      q: 'How much notice do I need to swap a shift?',
      answerHint: '48 hours ahead',
      truth: 'Post the shift you want to swap in the team chat at least 48 hours ahead. A swap counts only after the shift lead approves it in the rota app.',
      example: 'Usually 24 hours is enough, as long as a coworker agrees to cover for you. Let your manager know too.',
    },
  ];

  /** Level 4 questions. `answerHint` finds the chunk that should win. */
  const SEARCH_QUESTIONS = [
    { q: 'When do we close on Sunday?', answerHint: 'Sundays' },
    { q: 'How many holiday days do I get?', answerHint: '25 days' },
    { q: 'What is the alarm code?', answerHint: '2741' },
    { q: 'How much is my employee perk on lunch?', answerHint: '40% off', synonym: true },
  ];

  const MAP_PROBES = ['coffee machine broken', 'time off', 'internet password', 'when do I get paid'];

  const ANSWER_QUESTIONS = [
    'What do I do if the machine shows E4?',
    'Can my family use the discount?',
    'What is the manager\u2019s mobile number?',
  ];
  const TRICK_QUESTION = ANSWER_QUESTIONS[2];

  /** Text that marks the chunk holding the answer, or null for questions we have no answer key for. */
  function answerHintFor(question) {
    const known = [...CLOSED_BOOK, ...SEARCH_QUESTIONS,
      { q: ANSWER_QUESTIONS[0], answerHint: 'Refill the tank' },
      { q: ANSWER_QUESTIONS[1], answerHint: 'Family members' }];
    const match = known.find((x) => x.q === question);
    return match ? match.answerHint : null;
  }

  const LEVELS = [
    { key: 'closed', title: 'Closed book', term: 'LLM without RAG', goal: 'Ask a model about a document it has never seen.',
      learned: 'A model only knows its training data. Asked about your private document, it guesses or gives up.' },
    { key: 'chunk', title: 'Cut the book', term: 'Chunking', goal: 'Keep the whole E4 fix inside one chunk.',
      learned: 'Search works on pieces. Cut an idea in half and search may return only half the answer.' },
    { key: 'embed', title: 'Map the meaning', term: 'Embedding', goal: 'Drop two of your own phrases onto the map.',
      learned: 'An embedding turns text into numbers, so texts with similar meaning sit close together.' },
    { key: 'retrieve', title: 'Find the page', term: 'Retrieval', goal: 'Guess the right chunk, then let the search check you.',
      learned: 'Search scores every chunk against the question and keeps the top few, called top-k. A reranker can reorder them first.' },
    { key: 'augment', title: 'Build the prompt', term: 'Augmentation', goal: 'Pack the best chunks into the prompt.',
      learned: 'The model gets one prompt: the rules, the best chunks and the question.' },
    { key: 'generate', title: 'Answer with sources', term: 'Generation', goal: 'Get two grounded answers. One question is a trick.',
      learned: 'The model answers from those chunks and cites them. If the answer isn\u2019t there, it should say so.' },
    { key: 'boss', title: 'Your own book', term: 'The full RAG pipeline', goal: 'Run the full pipeline on a document you bring.' },
  ];

  /**
   * Chunking methods for level 2. `controls` lists the settings a method uses.
   * Those in CHUNK_METHODS_MORE are explained but not run: they need a model, or change search itself.
   */
  const CHUNK_METHODS = [
    { mode: 'fixed', name: 'Fixed size', controls: ['size', 'overlap'],
      how: 'Cuts every N words, wherever that lands. Overlap repeats the last few words in the next chunk. With overlap it\u2019s also called a sliding window.',
      good: 'Fast, predictable, a good baseline.', weak: 'Cuts through the middle of sentences and ideas.' },
    { mode: 'sentence', name: 'Sentence', controls: ['size'],
      how: 'Finds where sentences end, then packs whole sentences together until the size is reached.',
      good: 'Every chunk reads cleanly. Suits articles and FAQs.', weak: 'Can still split an idea that runs over several sentences.' },
    { mode: 'recursive', name: 'Recursive', controls: ['size'],
      how: 'Tries the biggest break first: paragraphs. If a piece is still too long, it tries lines, then sentences, then words.',
      good: 'The usual default for plain text. Keeps related text together and respects the size.', weak: 'Looks at punctuation and layout, not meaning.' },
    { mode: 'section', name: 'By section', controls: [],
      how: 'Follows the document\u2019s own structure, such as headings, paragraphs or Markdown and HTML tags. Here, each paragraph is a chunk. Also called structure-based chunking.',
      good: 'Handbooks, docs and web pages with clear sections.', weak: 'Sizes vary a lot, and messy files have no structure to follow.' },
    { mode: 'semantic', name: 'Semantic', controls: ['cut'],
      how: 'Compares neighbouring sentences and cuts where the topic changes most. Real systems compare embeddings. This lab compares words, so it runs offline.',
      good: 'Long text that changes topic without headings.', weak: 'Slower and costs more, since every sentence is embedded. Not always better than recursive.' },
  ];
  const CHUNK_METHODS_MORE = [
    { name: 'Parent-child',
      how: 'Searches small chunks, but gives the model the bigger section each one came from. Also called small-to-big.',
      good: 'Precise search and full context together.', weak: 'You store two levels, and prompts get longer.' },
    { name: 'Contextual',
      how: 'A model writes a line or two saying where each chunk fits in the document. That line is added to the chunk before embedding.',
      good: 'Chunks that make no sense alone, like \u201cit rose 3%\u201d.', weak: 'One model call per chunk when you build the index.' },
    { name: 'Late chunking',
      how: 'Runs the whole document through the embedding model first, then cuts. Each chunk\u2019s vector already knows the text around it.',
      good: 'Text full of \u201cit\u201d and \u201cthey\u201d.', weak: 'Needs a long-context embedding model that exposes token vectors.' },
    { name: 'LLM-based',
      how: 'Asks a language model to decide where to cut, or to rewrite the text as short standalone facts. Also called agentic chunking.',
      good: 'Small, valuable, messy documents.', weak: 'The slowest and most expensive, and results can change between runs.' },
  ];

  /** Embedding methods for level 3. The first three run in the page; 'dense' needs a connected model. */
  const EMBED_METHODS = [
    { mode: 'onehot', name: 'One-hot',
      how: 'Every word in the vocabulary gets its own slot: 1 if the text has it, 0 if not. For a whole sentence it\u2019s also called multi-hot.',
      good: 'Learning the idea. Simple yes-or-no features.', weak: 'Huge, mostly zeros, and every word counts the same.' },
    { mode: 'counts', name: 'Bag of words',
      how: 'One slot per word again, but it holds how many times the word appears.',
      good: 'A quick baseline for sorting text into groups.', weak: 'Ignores word order: \u201cdog bites man\u201d equals \u201cman bites dog\u201d.' },
    { mode: 'tfidf', name: 'TF-IDF',
      how: 'Multiplies how often a word appears here (TF) by how rare it is across all chunks (IDF). Rare words count more. This lab uses it when no embedding model is connected.',
      good: 'Exact words: names, codes, error numbers. No model needed.', weak: 'Can\u2019t match synonyms. \u201cShut\u201d and \u201cclose\u201d share nothing.' },
    { mode: 'dense', name: 'Dense model',
      how: 'A neural network reads the whole text and returns a fixed-size list, often 384 to 3,072 numbers. It learned from many examples to place similar meanings close together.',
      good: 'What most RAG systems use. Matches meaning, not just words.', weak: 'Costs time or money, and can miss exact codes and names.' },
  ];
  const EMBED_METHODS_MORE = [
    { name: 'Word2Vec',
      how: 'Learns one dense vector per word from the words around it. GloVe is similar. To get a sentence vector, people often average the words.',
      good: 'The famous example: king \u2212 man + woman lands near queen.', weak: 'One vector per word, so a river \u201cbank\u201d and a money \u201cbank\u201d look the same.' },
    { name: 'BM25',
      how: 'A keyword score, not an embedding. Like TF-IDF, but repeats count less and less, and long texts don\u2019t win just by being long.',
      good: 'The usual keyword half of hybrid search.', weak: 'Words must match, as with TF-IDF.' },
    { name: 'SPLADE',
      how: 'A neural network gives a weight to each vocabulary word, including related words the text never used. Called learned sparse.',
      good: 'Keyword-style search that also handles some synonyms.', weak: 'Needs a model to run, and makes a bigger index than BM25.' },
    { name: 'ColBERT',
      how: 'Keeps one vector per token instead of one per chunk, then matches each question token to its best partner. Called late interaction.',
      good: 'Fine detail that a single vector blurs.', weak: 'Many more vectors to store.' },
  ];
  /** Interview questions for level 3: [question, answer]. */
  const EMBED_QA = [
    ['Cosine, dot product or Euclidean distance?', 'Cosine compares direction only. Dot product also counts length. Euclidean is the straight-line distance. If all vectors have length 1, the three give the same ranking, and dot product is the cheapest. Use the one your model was trained for.'],
    ['Why must the question and the chunks use the same model?', 'Each model has its own space, so number 7 in one means nothing in another. If you change the model, you must embed every chunk again.'],
    ['Are more dimensions better?', 'They can hold more detail, but cost storage and speed. 1,536 numbers of 4 bytes each is about 6 KB per chunk, so a million chunks need about 6 GB before the index.'],
    ['Sparse or dense?', 'Sparse vectors (TF-IDF, SPLADE) are mostly zeros and good at exact words. Dense vectors are good at meaning. Hybrid search runs both and merges the results, often with reciprocal rank fusion.'],
    ['How is search fast with millions of vectors?', 'Vector databases use approximate nearest neighbour search, such as HNSW or IVF. It checks a small share of the vectors, so it\u2019s much faster but can miss a few true matches.'],
    ['Bi-encoder or cross-encoder?', 'A bi-encoder embeds question and chunk separately, so chunks can be stored ahead of time. A cross-encoder reads both together: more accurate, but too slow for every chunk. So search with the first, then rerank the top results with the second.'],
  ];

  /** Level 4: ways to retrieve, explained only. */
  const RETRIEVE_INFO = [
    { name: 'Vector search', how: 'Compares the question\u2019s embedding with every chunk\u2019s. This is what you just ran. Also called semantic or dense retrieval.', good: 'Questions worded differently from the document.', weak: 'Can miss exact codes, names and numbers.' },
    { name: 'Keyword search', how: 'Scores chunks by shared words, usually with BM25. Also called sparse or lexical search.', good: 'Exact terms, like an error code.', weak: 'No shared word, no match.' },
    { name: 'Hybrid search', how: 'Runs vector and keyword search, then merges both lists. You can try the merge in step 2.', good: 'A strong default for real systems.', weak: 'Two indexes to run and keep in sync.' },
    { name: 'Multi-query', how: 'A model rewrites the question in several ways. Each one is searched and the results are merged.', good: 'Short or vague questions.', weak: 'An extra model call and more searches.' },
    { name: 'HyDE', how: 'A model writes a made-up answer first, and search uses that text\u2019s embedding. A fake answer often looks more like the real chunk than the question does.', good: 'Questions that look nothing like the documents.', weak: 'A wrong guess can lead search the wrong way.' },
    { name: 'Metadata filter', how: 'Narrows the chunks by facts such as date, team or access rights, before or during search.', good: 'Permissions, and keeping old documents out.', weak: 'Only as good as the labels on your documents.' },
  ];
  /** Level 4: rerankers. 'llm' needs a connected model. */
  const RERANK_METHODS = [
    { mode: 'none', name: 'No reranking', how: 'Keeps the order from search.', good: 'Speed, and a baseline to compare against.', weak: 'The best chunk may sit just below the cut.' },
    { mode: 'hybrid', name: 'Hybrid (RRF)', how: 'Ranks chunks by vectors and by keywords, then adds 1 \u00f7 (60 + position) from each list. Called reciprocal rank fusion.', good: 'Mixing scores that use different scales, since only positions count.', weak: 'Strictly it merges two lists. It doesn\u2019t read the text again.' },
    { mode: 'mmr', name: 'MMR', how: 'Picks one chunk at a time: close to the question, but unlike those already picked. Short for maximal marginal relevance.', good: 'Documents that repeat themselves.', weak: 'Can swap a relevant chunk for one that is only different.' },
    { mode: 'llm', name: 'LLM reranker', how: 'Shows a language model the question and the candidates, and asks for them in order.', good: 'Quality without training anything.', weak: 'Slow and costly on every question. The reply must be checked.' },
  ];
  const RERANK_METHODS_MORE = [
    { name: 'Cross-encoder', how: 'A small model reads the question and one chunk together and gives a relevance score. It repeats this for every candidate.', good: 'The usual answer to \u201chow would you rerank?\u201d. Accurate, and cheaper than an LLM.', weak: 'Too slow for every chunk, so only the top 20 to 100 candidates.' },
    { name: 'ColBERT', how: 'Compares each question token with every chunk token, using vectors stored ahead of time.', good: 'Between vector search and a cross-encoder in speed and quality.', weak: 'Stores a vector per token.' },
    { name: 'Learning to rank', how: 'Trains a model on signals such as score, freshness and clicks.', good: 'Search with lots of user data.', weak: 'Needs labelled examples or click logs.' },
  ];
  const RETRIEVE_QA = [
    ['Why rerank at all?', 'Vector search squeezes each chunk into one vector, so it\u2019s fast but rough. A reranker looks closer, but is slow. So search picks 20 to 100 candidates and the reranker picks the best 3 to 5.'],
    ['How do you choose k?', 'There are two: how many to retrieve, and how many to keep. Retrieve enough that the answer is almost always among them. Keep few, since extra chunks add cost and noise. Then measure on real questions.'],
    ['Can reranking fix bad retrieval?', 'No. It only reorders what search found. If the right chunk isn\u2019t among the candidates, work on chunking, embeddings or hybrid search.'],
    ['How do you measure retrieval?', 'Recall@k: how often the right chunk is in the top k. MRR: how high the first right chunk sits. nDCG: how good the whole order is when some chunks matter more than others.'],
    ['What is \u201clost in the middle\u201d?', 'Models can pay less attention to the middle of a long prompt. Keep few chunks and put the best ones first or last.'],
  ];

  const api = { SUPPORT, REPO, RETRIEVE_INFO, RERANK_METHODS, RERANK_METHODS_MORE, RETRIEVE_QA, EMBED_METHODS, EMBED_METHODS_MORE, EMBED_QA, CHUNK_METHODS, CHUNK_METHODS_MORE, HANDBOOK, E4_START, E4_END, CLOSED_BOOK, SEARCH_QUESTIONS, MAP_PROBES, ANSWER_QUESTIONS, TRICK_QUESTION, answerHintFor, LEVELS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CONTENT = api;
})(typeof window !== 'undefined' ? window : globalThis);
