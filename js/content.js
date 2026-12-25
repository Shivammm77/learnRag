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
    { key: 'closed', title: 'Closed book', term: 'LLM without RAG', goal: 'Ask the AI about a handbook it has never read.',
      learned: 'An AI model only knows what it was trained on. Ask about your private document, and it guesses or gives up.' },
    { key: 'chunk', title: 'Cut the book', term: 'Chunking', goal: 'Keep the full E4 fix inside one chunk.',
      learned: 'We cut the document into small pieces called chunks. If you cut an idea in half, search may find only half the answer.' },
    { key: 'embed', title: 'Map the meaning', term: 'Embedding', goal: 'Put two phrases on the map.',
      learned: 'Embedding turns text into numbers. Texts with a similar meaning get similar numbers.' },
    { key: 'retrieve', title: 'Find the page', term: 'Retrieval', goal: 'Guess the right chunk, then check with search.',
      learned: 'Search gives every chunk a score and keeps the best few. This is called top-k. A reranker can improve the order first.' },
    { key: 'augment', title: 'Build the prompt', term: 'Augmentation', goal: 'Put the best chunks into the prompt.',
      learned: 'We send the model one message, called the prompt. It holds the rules, the best chunks and the question.' },
    { key: 'generate', title: 'Answer with sources', term: 'Generation', goal: 'Get two answers. One question is a trick.',
      learned: 'The model writes the answer from those chunks and shows its sources. If the answer isn\u2019t there, it should say so.' },
    { key: 'boss', title: 'Your own book', term: 'The full RAG pipeline', goal: 'Run all the steps on your own document.' },
  ];

  /**
   * Chunking methods for level 2. `controls` lists the settings a method uses.
   * Those in CHUNK_METHODS_MORE are explained but not run: they need a model, or change search itself.
   */
  const CHUNK_METHODS = [
    { mode: 'fixed', name: 'Fixed size', controls: ['size', 'overlap'],
      how: 'Cuts after every N words. Overlap repeats the last few words in the next chunk. With overlap, it is also called a sliding window.',
      good: 'Fast and simple. A good first try.', weak: 'Can cut a sentence in the middle.' },
    { mode: 'sentence', name: 'Sentence', controls: ['size'],
      how: 'Never cuts inside a sentence. It adds full sentences to a chunk until the chunk is full.',
      good: 'Articles and FAQs. Every chunk is easy to read.', weak: 'Can still split an idea that needs several sentences.' },
    { mode: 'recursive', name: 'Recursive', controls: ['size'],
      how: 'Cuts at paragraphs first. If a piece is still too long, it cuts at lines, then sentences, then words.',
      good: 'Most plain text. This is the common default.', weak: 'Looks at the layout, not the meaning.' },
    { mode: 'section', name: 'By section', controls: [],
      how: 'Uses the document\u2019s own parts, like headings and paragraphs. Here, each paragraph is one chunk. Also called structure-based chunking.',
      good: 'Handbooks, docs and web pages with clear headings.', weak: 'Some chunks are big and some are small. Messy files have no clear parts.' },
    { mode: 'semantic', name: 'Semantic', controls: ['cut'],
      how: 'Compares each sentence with the next one, and cuts where the topic changes. Real systems compare embeddings. This lab compares words, so it works offline.',
      good: 'Long text with no headings.', weak: 'Slower and costs more. Not always better than recursive.' },
  ];
  const CHUNK_METHODS_MORE = [
    { name: 'Parent-child',
      how: 'Searches small chunks, but gives the model the bigger section around the match. Also called small-to-big.',
      good: 'Exact search, with enough text around the match.', weak: 'You store two sizes, and prompts get longer.' },
    { name: 'Contextual',
      how: 'An AI model writes a short note for each chunk, saying where it fits in the document. The note is added before embedding.',
      good: 'Chunks that make no sense alone, like \u201cit rose 3%\u201d.', weak: 'You pay for one model call per chunk.' },
    { name: 'Late chunking',
      how: 'Embeds the whole document first and cuts it after. So each chunk\u2019s vector also knows the text around it.',
      good: 'Text with many words like \u201cit\u201d and \u201cthey\u201d.', weak: 'Needs an embedding model that can read long text and give a vector for each token.' },
    { name: 'LLM-based',
      how: 'Asks an AI model where to cut, or asks it to rewrite the text as short facts. Also called agentic chunking.',
      good: 'Small but important documents that are messy.', weak: 'The slowest and most costly way. Results can change each time.' },
  ];

  /** Embedding methods for level 3. The first three run in the page; 'dense' needs a connected model. */
  const EMBED_METHODS = [
    { mode: 'onehot', name: 'One-hot',
      how: 'Every known word gets its own place in a list. Write 1 if the text has the word, and 0 if not. For a full sentence it is also called multi-hot.',
      good: 'Learning the basic idea.', weak: 'The list is very long and mostly zeros. Every word counts the same.' },
    { mode: 'counts', name: 'Bag of words',
      how: 'The same list, but it stores how many times each word appears.',
      good: 'A quick first try at sorting text into groups.', weak: 'Ignores word order. \u201cDog bites man\u201d and \u201cman bites dog\u201d look the same.' },
    { mode: 'tfidf', name: 'TF-IDF',
      how: 'TF is how often a word appears in this text. IDF is how rare the word is in all chunks. Multiply them, so rare words count more. This lab uses it when no embedding model is connected.',
      good: 'Exact words like names, codes and error numbers. Needs no AI model.', weak: 'Doesn\u2019t know that \u201cshut\u201d and \u201cclose\u201d mean the same.' },
    { mode: 'dense', name: 'Dense model',
      how: 'An AI model reads the text and returns a list of numbers, often 384 to 3,072 of them. It has learned to give similar meanings similar numbers.',
      good: 'Matching meaning, not just words. Most RAG systems use this.', weak: 'Costs time or money. Can miss exact codes and names.' },
  ];
  const EMBED_METHODS_MORE = [
    { name: 'Word2Vec',
      how: 'Learns one vector for each word from the words near it. GloVe is similar. For a sentence, people often take the average of its words.',
      good: 'Showing how meaning becomes numbers: king \u2212 man + woman is close to queen.', weak: 'One vector per word. So a river \u201cbank\u201d and a money \u201cbank\u201d look the same.' },
    { name: 'BM25',
      how: 'A keyword score, not an embedding. It is like TF-IDF, but repeating a word helps less each time, and long texts don\u2019t win just because they are long.',
      good: 'The keyword part of hybrid search.', weak: 'The words must match, like in TF-IDF.' },
    { name: 'SPLADE',
      how: 'An AI model gives each word a weight. It also adds related words that are not in the text. This is called learned sparse.',
      good: 'Keyword search that also knows some words with the same meaning.', weak: 'Needs a model to run, and takes more space than BM25.' },
    { name: 'ColBERT',
      how: 'Keeps one vector for each token, not one for the whole chunk. Each question token is matched with its best partner. This is called late interaction.',
      good: 'Small details that one vector can lose.', weak: 'Many more vectors to store.' },
  ];
  /** Interview questions for level 3: [question, answer]. */
  const EMBED_QA = [
    ['Cosine, dot product or Euclidean distance?', 'Cosine looks only at direction. Dot product looks at direction and length. Euclidean is the straight-line distance. If all vectors have length 1, all three give the same order, and dot product is the fastest. Use the one your model was trained with.'],
    ['Why must the question and the chunks use the same model?', 'Each model makes its own kind of numbers, so you can\u2019t compare numbers from two models. If you change the model, you must embed every chunk again.'],
    ['Are more dimensions better?', 'More numbers can hold more detail, but they need more space and time. Example: 1,536 numbers of 4 bytes is about 6 KB per chunk. One million chunks need about 6 GB, plus the index.'],
    ['Sparse or dense?', 'Sparse vectors (TF-IDF, SPLADE) are mostly zeros and are good for exact words. Dense vectors are good for meaning. Hybrid search uses both and joins the results, often with reciprocal rank fusion (RRF).'],
    ['How is search fast with millions of vectors?', 'Vector databases don\u2019t check every vector. They use approximate nearest neighbour (ANN) search, such as HNSW or IVF. It is much faster, but can miss a few good matches.'],
    ['Bi-encoder or cross-encoder?', 'A bi-encoder embeds the question and the chunk separately, so you can store chunk vectors early. A cross-encoder reads both together. It is more accurate but slow. So use the first to search, and the second to rerank the best results.'],
  ];

  /** Level 4: ways to retrieve, explained only. */
  const RETRIEVE_INFO = [
    { name: 'Vector search', how: 'Compares the question\u2019s vector with every chunk\u2019s vector. You just used this. Also called semantic or dense retrieval.', good: 'Questions that use different words from the document.', weak: 'Can miss exact codes, names and numbers.' },
    { name: 'Keyword search', how: 'Finds chunks that share words with the question, usually with BM25. Also called sparse or lexical search.', good: 'Exact words, like an error code.', weak: 'If no word is the same, it finds nothing.' },
    { name: 'Hybrid search', how: 'Runs vector search and keyword search, then joins the two lists. You can try this in step 2.', good: 'A strong first choice for real systems.', weak: 'You have two indexes to run and update.' },
    { name: 'Multi-query', how: 'An AI model writes the question in several ways. We search with each one and join the results.', good: 'Short or unclear questions.', weak: 'One more model call and more searches.' },
    { name: 'HyDE', how: 'An AI model first writes a made-up answer. We search with that answer, because it often looks more like the right chunk than the question does.', good: 'Questions that look very different from the documents.', weak: 'A wrong made-up answer can lead search the wrong way.' },
    { name: 'Metadata filter', how: 'Keeps only chunks that match facts like date, team or who may read them. This happens before or during search.', good: 'Access rules, and leaving out old documents.', weak: 'Works only if your documents have good labels.' },
  ];
  /** Level 4: rerankers. 'llm' needs a connected model. */
  const RERANK_METHODS = [
    { mode: 'none', name: 'No reranking', how: 'Keeps the order that search gave.', good: 'Speed. Also good to compare with the other methods.', weak: 'The best chunk may be just below the cut.' },
    { mode: 'hybrid', name: 'Hybrid (RRF)', how: 'Makes two lists: one by vectors, one by keywords. Each list gives a chunk 1 \u00f7 (60 + position) points. Add them up. This is called reciprocal rank fusion.', good: 'Joining scores that can\u2019t be compared directly, because only the position counts.', weak: 'It only joins two lists. It doesn\u2019t read the text again.' },
    { mode: 'mmr', name: 'MMR', how: 'Picks chunks one by one. Each must be close to the question, but different from the ones already picked. Short for maximal marginal relevance.', good: 'Documents that say the same thing many times.', weak: 'May pick a chunk that is different but not useful.' },
    { mode: 'llm', name: 'LLM reranker', how: 'Gives an AI model the question and the chunks, and asks it to put them in order.', good: 'Good results without training a model.', weak: 'Slow and costly for every question. You must check its reply.' },
  ];
  const RERANK_METHODS_MORE = [
    { name: 'Cross-encoder', how: 'A small AI model reads the question and one chunk together, and gives a score. It does this for each chunk that search found.', good: 'The common answer to \u201chow would you rerank?\u201d. Accurate, and cheaper than an LLM.', weak: 'Too slow for all chunks, so use it on the top 20 to 100 only.' },
    { name: 'ColBERT', how: 'Compares each question token with each chunk token. The chunk vectors are stored early to save time.', good: 'A middle choice: better than vector search, faster than a cross-encoder.', weak: 'Stores one vector for every token.' },
    { name: 'Learning to rank', how: 'Trains a model on signals like score, date and user clicks.', good: 'Search with a lot of user data.', weak: 'Needs labelled examples or click data.' },
  ];
  const RETRIEVE_QA = [
    ['Why rerank at all?', 'Vector search puts a whole chunk into one vector. It is fast but not exact. A reranker looks more closely, but it is slow. So search finds 20 to 100 chunks, and the reranker picks the best 3 to 5.'],
    ['How do you choose k?', 'You choose two numbers: how many chunks to find, and how many to keep. Find enough so the right one is almost always there. Keep only a few, because extra chunks cost more and can confuse the model. Then test with real questions.'],
    ['Can reranking fix bad retrieval?', 'No. It only changes the order of what search found. If the right chunk is not there, improve the chunking, the embeddings, or use hybrid search.'],
    ['How do you measure retrieval?', 'Recall@k: how often the right chunk is in the top k. MRR: how high the first right chunk is. nDCG: how good the whole order is, when some chunks matter more.'],
    ['What is \u201clost in the middle\u201d?', 'Models can pay less attention to the middle of a long prompt. So use only a few chunks, and put the best ones first or last.'],
  ];

  const api = { SUPPORT, REPO, RETRIEVE_INFO, RERANK_METHODS, RERANK_METHODS_MORE, RETRIEVE_QA, EMBED_METHODS, EMBED_METHODS_MORE, EMBED_QA, CHUNK_METHODS, CHUNK_METHODS_MORE, HANDBOOK, E4_START, E4_END, CLOSED_BOOK, SEARCH_QUESTIONS, MAP_PROBES, ANSWER_QUESTIONS, TRICK_QUESTION, answerHintFor, LEVELS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CONTENT = api;
})(typeof window !== 'undefined' ? window : globalThis);
