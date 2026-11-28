"""
CareerBridge AI - NLP engine.

Two local, offline NLP models (no internet needed after the first download):

* spaCy  (en_core_web_sm)        tokenization, lemmatization, part-of-speech
                                 tagging, dependency parsing and Named Entity
                                 Recognition (organisations, dates, percents...)
* BGE-small sentence embeddings  turn a sentence into 384 numbers that capture
  (via fastembed / ONNX)         its MEANING, so we can compare texts that use
                                 completely different words.

Used for:
  1. classify_heading()      unknown section titles ("What I've Built" -> projects)
  2. infer_skills()          skills a resume describes but never names
  3. analyze_bullets()       writing quality: action verbs, passive voice, weak
                             phrases, measurable results (NER)
  4. extract_entities()      organisations / places / people from text
  5. semantic_similarity()   resume <-> job description content match

Everything degrades gracefully: if the libraries or models are missing, each
function returns None / [] and the rule-based parser keeps working.
"""
import os
import re
import threading

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_DIR = os.path.join(BACKEND_DIR, "nlp_models")
EMBED_MODEL = "BAAI/bge-small-en-v1.5"
SPACY_MODEL = "en_core_web_sm"

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")

_lock = threading.RLock()   # re-entrant: model loading embeds the prototypes while holding it
_state = {"spacy": None, "embedder": None, "spacy_error": None, "embed_error": None, "loaded": False}
_embed_cache = {}
_EMBED_CACHE_MAX = 5000


# ---------------------------------------------------------------------
# Model loading (lazy, thread-safe, once)
# ---------------------------------------------------------------------

def load_models():
    """Load both models once. Safe to call many times."""
    if _state["loaded"]:
        return
    with _lock:
        if _state["loaded"]:
            return
        try:
            import spacy
            _state["spacy"] = spacy.load(SPACY_MODEL, disable=["textcat"])
        except Exception as exc:  # library or model missing
            _state["spacy_error"] = str(exc)
        try:
            from fastembed import TextEmbedding
            _state["embedder"] = TextEmbedding(EMBED_MODEL, cache_dir=MODEL_DIR)
        except Exception as exc:
            _state["embed_error"] = str(exc)
        _state["loaded"] = True
        _prepare_prototypes()


def status() -> dict:
    load_models()
    return {
        "spacy": _state["spacy"] is not None,
        "embeddings": _state["embedder"] is not None,
        "spacy_model": SPACY_MODEL if _state["spacy"] else None,
        "embedding_model": EMBED_MODEL if _state["embedder"] else None,
        "errors": {k: v for k, v in (("spacy", _state["spacy_error"]), ("embeddings", _state["embed_error"])) if v},
    }


def has_spacy() -> bool:
    load_models()
    return _state["spacy"] is not None


def has_embeddings() -> bool:
    load_models()
    return _state["embedder"] is not None


# ---------------------------------------------------------------------
# Embeddings
# ---------------------------------------------------------------------

def embed(texts):
    """Return a (n, 384) numpy array of L2-normalised sentence vectors, or None."""
    if not texts or not has_embeddings():
        return None
    import numpy as np

    missing = [t for t in dict.fromkeys(texts) if t not in _embed_cache]
    if missing:
        with _lock:
            vectors = list(_state["embedder"].embed(missing))
        for text, vec in zip(missing, vectors):
            vec = np.asarray(vec, dtype="float32")
            norm = float(np.linalg.norm(vec)) or 1.0
            if len(_embed_cache) >= _EMBED_CACHE_MAX:
                _embed_cache.clear()
            _embed_cache[text] = vec / norm
    return np.vstack([_embed_cache[t] for t in texts])


def semantic_similarity(text_a: str, text_b: str):
    """Cosine similarity (roughly 0.3 unrelated ... 1.0 identical), or None."""
    if not text_a or not text_b:
        return None
    vecs = embed([text_a[:2000], text_b[:2000]])
    if vecs is None:
        return None
    return float(vecs[0] @ vecs[1])


# ---------------------------------------------------------------------
# 1. Section heading classification
# ---------------------------------------------------------------------
# Several phrasings per section; a heading is assigned to the closest one.

HEADING_PROTOTYPES = {
    "summary": ["professional summary", "about me", "profile", "who I am", "personal statement",
                "introduction about myself"],
    "objective": ["career objective", "my career goal", "what I am looking for", "career aspiration"],
    "education": ["education", "academic qualifications", "academic background", "my studies",
                  "schooling and college", "where I studied", "degrees and academics", "relevant coursework"],
    "skills": ["technical skills", "my skills", "technologies I know", "tools and technologies",
               "what I know", "tech stack", "expertise", "programming skills", "tools I use"],
    "experience": ["work experience", "where I have worked", "employment history", "internships",
                   "professional journey", "jobs and internships", "career history"],
    "projects": ["projects", "things I have built", "my work", "portfolio", "what I have built",
                 "personal projects", "academic projects", "side projects"],
    "certifications": ["certifications", "courses completed", "licenses and certificates",
                       "online courses and trainings", "credentials"],
    "achievements": ["achievements", "awards and honors", "accomplishments", "competitions won",
                     "extracurricular activities", "positions of responsibility", "volunteering",
                     "volunteer work"],
    "languages": ["languages known", "spoken languages"],
    "soft_skills": ["soft skills", "personal strengths", "interpersonal skills"],
    "ignore": ["hobbies and interests", "declaration", "personal details", "references", "things I enjoy"],
}
HEADING_THRESHOLD = 0.83      # tuned: real headings 0.86+, project titles/names < 0.72, job titles ~0.78-0.82
HEADING_MARGIN = 0.02

_ROLE_WORDS = re.compile(
    r"(intern|developer|engineer|analyst|designer|manager|consultant|trainee|associate|scientist|"
    r"specialist|assistant|executive|architect|programmer|tester|lead|officer)")

_proto = {"heading_labels": None, "heading_vecs": None, "skill_names": None, "skill_vecs": None}


def classify_heading(text: str):
    """Map an unfamiliar heading to a section name, or None if not confident."""
    if not has_embeddings() or _proto["heading_vecs"] is None:
        return None
    clean = re.sub(r"[^A-Za-z&' ]+", " ", text).strip().lower()
    if not clean or len(clean.split()) > 6:
        return None
    # Job titles ("Web Development Intern") look like headings but are not.
    if _ROLE_WORDS.search(clean):
        return None
    vec = embed([clean])[0]
    sims = _proto["heading_vecs"] @ vec
    order = sims.argsort()[::-1]
    best, second = order[0], None
    best_label = _proto["heading_labels"][best]
    for idx in order[1:]:
        if _proto["heading_labels"][idx] != best_label:
            second = idx
            break
    best_sim = float(sims[best])
    margin = best_sim - float(sims[second]) if second is not None else 1.0
    if best_sim >= HEADING_THRESHOLD and margin >= HEADING_MARGIN:
        return best_label, round(best_sim, 3)
    return None


# ---------------------------------------------------------------------
# 2. Skill inference from descriptions
# ---------------------------------------------------------------------
# Plain-English descriptions of what doing a skill looks like on a resume.

SKILL_CONCEPTS = {
    "REST APIs": ["built REST API endpoints that other applications call over HTTP",
                  "developed backend web services returning JSON responses to the frontend"],
    "JWT Authentication": ["implemented secure user login with token based authentication",
                           "built user registration, login and session handling with tokens"],
    "Data Visualization": ["created charts and dashboards to visualise data and trends",
                           "built an analytics dashboard showing revenue and customer metrics"],
    "Data Analysis": ["analysed datasets to find trends and business insights",
                      "wrote queries to analyse customer behaviour and sales data"],
    "Data Cleaning": ["cleaned and preprocessed raw data, handling missing values and outliers"],
    "Machine Learning": ["trained a machine learning model to predict or classify outcomes",
                         "built a classification model and evaluated its accuracy",
                         "built a model that classifies data into categories using algorithms"],
    "Computer Vision": ["detected and recognised objects in images or camera video",
                        "processed camera images to identify shapes, faces or objects",
                        "trained image processing models to classify pictures by colour and shape"],
    "NLP": ["analysed text and language to classify documents or detect sentiment",
            "processed natural language text such as news articles or reviews"],
    "Responsive Design": ["made web pages work well on mobile phones, tablets and desktops",
                          "built mobile-responsive user interfaces"],
    "Unit Testing": ["wrote automated unit tests to verify the code works correctly"],
    "CI/CD": ["automated building, testing and deploying the application on every code push"],
    "Docker": ["packaged the application into containers for consistent deployment"],
    "Cloud Computing": ["deployed and hosted the application on a cloud platform",
                        "configured cloud servers with auto scaling and load balancing"],
    "Agile": ["worked in sprints with daily stand-ups in an agile team"],
    "Microservices": ["split the backend into small independent services that communicate over the network"],
    "IoT": ["connected sensors and microcontrollers to send real-time data to a dashboard"],
    "Payment Integration": ["integrated an online payment gateway for customer checkout"],
    "Web Scraping": ["scraped and extracted data automatically from websites"],
    "Database Design": ["designed relational database tables, schemas and relationships"],
    "Git": ["used version control with branches, pull requests and code reviews"],
}
SKILL_THRESHOLD = 0.76        # tuned on real resume bullets: implied skills 0.78-0.93, unrelated <= 0.75


def infer_skills(sentences, already_have):
    """Skills implied by the text but not explicitly listed. Returns [{skill, score, evidence}]."""
    if not sentences or not has_embeddings() or _proto["skill_vecs"] is None:
        return []
    from skill_gap_service import same_skill

    sents = [s.strip() for s in sentences if 25 <= len(s.strip()) <= 400][:80]
    if not sents:
        return []
    vecs = embed(sents)
    sims = vecs @ _proto["skill_vecs"].T            # (sentences, concepts)
    best = {}
    for c_idx, skill in enumerate(_proto["skill_names"]):
        col = sims[:, c_idx]
        s_idx = int(col.argmax())
        score = float(col[s_idx])
        if score >= SKILL_THRESHOLD and (skill not in best or score > best[skill]["score"]):
            best[skill] = {"skill": skill, "score": round(score, 3), "evidence": sents[s_idx]}
    found = [v for v in best.values() if not any(same_skill(v["skill"], h) for h in already_have)]
    return sorted(found, key=lambda x: -x["score"])


# ---------------------------------------------------------------------
# 3. Writing quality of bullet points (spaCy)
# ---------------------------------------------------------------------

WEAK_OPENERS = re.compile(
    r"^(responsible for|worked on|working on|helped|assisted|involved in|participated in|"
    r"duties included|tasked with|in charge of|part of|did|made|handled)\b", re.I)
METRIC_LABELS = {"PERCENT", "CARDINAL", "MONEY", "QUANTITY", "TIME"}
STRONG_VERB_POS = {"VERB"}


def _as_sentence(text):
    """Resume bullets have no subject ("Engineered X"), which confuses the tagger.
    Parsing "I engineered X" gives the verb a subject, so it is tagged correctly."""
    t = text.strip()
    return "I " + t[:1].lower() + t[1:] if t else t


def _bullet_issues(doc, text):
    """doc must be parsed from _as_sentence(text): token 0 is the added 'I'."""
    issues = []
    tokens = [t for t in doc if not t.is_punct and not t.is_space]
    first = tokens[1] if len(tokens) > 1 else None
    starts_with_verb = bool(first is not None and (
        first.pos_ in STRONG_VERB_POS or first.tag_ in ("VBD", "VBN", "VBZ", "VBP")))
    if not starts_with_verb and text.split():
        # Backup: our curated action-verb list ("Leveraged", "Spearheaded"...)
        from resume_parser import ACTION_VERBS
        starts_with_verb = text.split()[0].lower().strip(",.;:") in ACTION_VERBS
    passive = any(t.dep_ in ("nsubjpass", "auxpass") for t in doc)
    weak = bool(WEAK_OPENERS.match(text.strip()))
    metrics = [e.text for e in doc.ents if e.label_ in METRIC_LABELS
               # "2D", "3D", "4G" are technical words, not measurable results
               and not re.fullmatch(r"\d\s*-?\s*[dDgG]", e.text.strip())]
    words = len(tokens) - 1
    if weak:
        issues.append("weak_opening")
    elif not starts_with_verb:
        issues.append("no_action_verb")
    if passive:
        issues.append("passive_voice")
    if not metrics:
        issues.append("no_metric")
    if words > 40:
        issues.append("too_long")
    elif words < 6:
        issues.append("too_short")
    return issues, starts_with_verb, passive, weak, metrics, (first.lemma_.lower() if first is not None else "")


ISSUE_TIPS = {
    "weak_opening": "Replace the weak opening (e.g. “Responsible for…”) with what you did: “Built…”, “Designed…”.",
    "no_action_verb": "Start with a strong action verb such as Built, Designed, Implemented or Optimised.",
    "passive_voice": "Use active voice: “I tested the API” → “Tested the API…” instead of “The API was tested”.",
    "no_metric": "Add a measurable result: a %, a number of users, time saved or accuracy.",
    "too_long": "Shorten to one clear line (under ~30 words).",
    "too_short": "Add detail: what you used and what the result was.",
}


def analyze_bullets(bullets, with_items=False):
    """NLP writing analysis of resume bullet points. Returns a dict (or (dict, items)) or None."""
    if not bullets or not has_spacy():
        return (None, None) if with_items else None
    nlp = _state["spacy"]
    items, verbs = [], []
    for text, doc in zip(bullets, nlp.pipe([_as_sentence(b[:600]) for b in bullets], batch_size=32)):
        issues, verb_first, passive, weak, metrics, lemma = _bullet_issues(doc, text)
        if verb_first and lemma:
            verbs.append(lemma)
        items.append({"text": text, "issues": issues, "metrics": metrics,
                      "passive": passive, "weak": weak, "action_verb": verb_first})
    total = len(items)
    repeated = sorted({v for v in verbs if verbs.count(v) >= 3})
    to_fix = sorted(items, key=lambda i: (-len([x for x in i["issues"] if x != "no_metric"]), -len(i["issues"])))
    report = {
        "total": total,
        "action_verb_count": sum(i["action_verb"] for i in items),
        "passive_count": sum(i["passive"] for i in items),
        "weak_count": sum(i["weak"] for i in items),
        "quantified_count": sum(bool(i["metrics"]) for i in items),
        "repeated_verbs": repeated,
        "score": round(100 * sum(1 for i in items if not (set(i["issues"]) - {"no_metric"})) / total) if total else 0,
        "examples": [
            {"text": i["text"], "issues": i["issues"], "tips": [ISSUE_TIPS[x] for x in i["issues"]]}
            for i in to_fix if i["issues"]
        ][:5],
        "metrics_found": sorted({m for i in items for m in i["metrics"]})[:12],
    }
    return (report, items) if with_items else report


# ---------------------------------------------------------------------
# 4. Named entities
# ---------------------------------------------------------------------

def extract_entities(text: str, labels=("ORG", "GPE", "PERSON", "DATE", "LOC")):
    """{label: [unique texts]} found by spaCy NER, or {}."""
    if not text or not has_spacy():
        return {}
    doc = _state["spacy"](text[:20000])
    out = {}
    for ent in doc.ents:
        if ent.label_ in labels:
            value = " ".join(ent.text.split()).strip(" ,.;:|")
            if len(value) >= 2 and value not in out.setdefault(ent.label_, []):
                out[ent.label_].append(value)
    return out


def person_name(text: str):
    """First PERSON entity (2-4 words) in a short piece of text."""
    if not text or not has_spacy():
        return None
    for ent in _state["spacy"](text[:500]).ents:
        words = ent.text.split()
        if ent.label_ == "PERSON" and 2 <= len(words) <= 4 and all(w[:1].isalpha() for w in words):
            return " ".join(w.capitalize() if w.isupper() else w for w in words)
    return None


# ---------------------------------------------------------------------
# Prototype vectors (computed once after the model loads)
# ---------------------------------------------------------------------

def _prepare_prototypes():
    if _state["embedder"] is None:
        return
    labels, phrases = [], []
    for label, items in HEADING_PROTOTYPES.items():
        for p in items:
            labels.append(label)
            phrases.append(p)
    _proto["heading_labels"] = labels
    _proto["heading_vecs"] = embed(phrases)

    names, descs = [], []
    for skill, items in SKILL_CONCEPTS.items():
        for d in items:
            names.append(skill)
            descs.append(d)
    _proto["skill_names"] = names
    _proto["skill_vecs"] = embed(descs)


def warm_up_in_background():
    """Start loading models without blocking server start-up."""
    threading.Thread(target=load_models, name="nlp-warmup", daemon=True).start()
