# ChunkCanvas

[ChunkCanvas.cc](https://chunkcanvas.cc) turns documents into chunks for retrieval (RAG), in six steps on one page:

1. **Upload files.** Drop files or a whole folder.
2. **Configure and parse.** Office files, web pages, e-books, text, code, and PDFs with text are read in your browser. Scans, images, audio, and video are read by a model you choose. Click **Parse** to start. Each file shows whether it is parsed.
3. **Review parsed text.** Correct the text before it is split.
4. **Chunking.** Set the size and overlap in tokens, and choose, order, or add separators. Click **Create chunks**. After that, they update as you change settings, and you can edit each one. Turn on **Merge all documents into one** to let a chunk hold the end of one document and the start of the next.
5. **Embeddings.** Choose a provider, a model, and the dimensions.
6. **Vector database.** Upload the chunks and vectors.

Every provider is listed with its state. Local servers are found automatically, and keys and addresses are in Settings.

Steps 2, 4, 5, and 6 each have a Python script that repeats that step on other files (`read.py`, `chunk.py`, `embed.py`, `upload.py`). **Generate full script** makes one `pipeline.py` that does all of them.

[demo.webm](https://github.com/user-attachments/assets/b0fd2071-111e-450a-b3df-8d3740e152ee)

## Document Support

<div align="center">

| Read with | PDF _(text)_ | PDF _(scan)_ | Images _(also HEIC)_ | Audio | Video |
| --- | :---: | :---: | :---: | :---: | :---: |
| Built-in reader | ✅ |   |   |   |   |
| <img src="public/tech-icons/openrouter.svg" height="14"/> OpenRouter | ✅ | ✅ | ✅ | ✅ | ✅ |
| Google AI Studio | ✅ | ✅ | ✅ | ✅ | ✅ |
| OpenAI | ✅ | ✅ | ✅ | ✅ |   |
| Anthropic | ✅ | ✅ | ✅ |   |   |
| Mistral AI | ✅ | ✅ | ✅ | ✅ |   |
| Hugging Face Inference Providers | ✅ | ✅ | ✅ | ✅ |   |
| Fireworks AI | ✅ | ✅ | ✅ |   |   |
| <img src="public/tech-icons/docling.svg" height="14"/> Docling | ✅ | ✅ |   |   |   |
| <img src="public/tech-icons/ollama.svg" height="14"/> Ollama | ✅ | ✅ | ✅ |   |   |
| <img src="public/tech-icons/vllm-color.svg" height="14"/> vLLM | ✅ | ✅ | ✅ | ✅ | ✅ |
| Any OpenAI-compatible service | ✅ | ✅ | ✅ | ✅ |   |

</div>

These files are read without an AI model: Word and PowerPoint _(.docx, .pptx)_, tables _(.xlsx, .csv, .tsv)_, web pages and e-books _(.html, .epub)_, and text, data, and code _(.txt, .md, .json, .xml, .yaml, .py, and more)_.

## Embeddings & Vector Databases

<table align="center">
<tr>
<td valign="top" width="50%">

| Embeddings Provider                                                   |     |
| --------------------------------------------------------------------- | --- |
| <img src="public/tech-icons/voyage-color.svg" height="15"/> Voyage AI | ☁️  |
| <img src="public/tech-icons/cohere-color.svg" height="15"/> Cohere    | ☁️  |
| <img src="public/tech-icons/openrouter.svg" height="15"/> OpenRouter  | ☁️  |
| Google AI Studio | ☁️  |
| OpenAI | ☁️  |
| Mistral AI | ☁️  |
| Hugging Face Inference Providers | ☁️  |
| Fireworks AI | ☁️  |
| <img src="public/tech-icons/ollama.svg" height="15"/> Ollama          | 🖥️  |
| <img src="public/tech-icons/vllm-color.svg" height="15"/> vLLM        | 🖥️  |
| Any OpenAI-compatible service | ☁️ 🖥️ |

</td>
<td valign="top" width="50%">

| Vector Database                                                                             |       |
| ------------------------------------------------------------------------------------------- | ----- |
| <img src="public/tech-icons/Pinecone-Icon--Streamline-Svg-Logos.svg" height="15"/> Pinecone | ☁️    |
| <img src="public/tech-icons/Chroma--Streamline-Svg-Logos.svg" height="15"/> ChromaDB        | ☁️ 🖥️ |
| <img src="public/tech-icons/MongoDB.svg" height="15"/> MongoDB Atlas                        | ☁️    |
| <img src="public/tech-icons/meta-color.svg" height="15"/> FAISS                             | 🖥️    |

</td>
</tr>
</table>

Anthropic has no embedding models.

Model lists are loaded live from each provider. Google AI Studio and OpenAI do not say what their models can read, so that part comes from OpenRouter's public list. Voyage AI and Pinecone have no API that lists models or regions, so those are read from their docs pages. No list is saved. The only model names in the code are the starting choices in `app/lib/constants.ts`.

---

## Quick Start (Docker)

```bash
git clone https://github.com/Rayen023/chunkcanvas.git
cd chunkcanvas/

docker volume create chunkcanvas-faiss-data
docker volume create chunkcanvas-chroma-data
docker compose up -d
```

| Service         | URL                        |
| --------------- | -------------------------- |
| Frontend        | http://localhost:7432      |
| Docling Backend | http://localhost:8020/docs |
| FAISS Backend   | http://localhost:8010/docs |
| Chroma Database | http://localhost:8030      |

---

## Manual Setup

### Frontend

```bash
npm install
npm run dev
```

### Backend (FastAPI + `uv`)

```bash
cd backend
uv sync
uv run uvicorn app.faiss_server:app --reload --port 8010
# separate terminal for Docling:
uv run uvicorn app.docling_server:app --reload --port 8020
```

---

## Local servers

The app looks for local servers on its own and offers the ones it finds. Change their addresses in Settings.

**Docling** needs nothing else. It downloads its models (about 500 MB) the first time it reads a PDF. To use Granite Docling on a vLLM server instead, send `vllm_url` with the request to `/docling/parse`.

**Ollama**: install it from [ollama.com](https://ollama.com), then pull a [vision model](https://ollama.com/search?c=vision) or an [embedding model](https://ollama.com/search?c=embedding).

```bash
ollama pull <model-name>
```

**vLLM** runs one model per server, so the app has an address for each use:

| Use                    | Default address         | Example                                                    |
| ---------------------- | ----------------------- | ---------------------------------------------------------- |
| PDFs, images, video    | `http://localhost:8000` | `vllm serve Qwen/Qwen3-VL-8B-Instruct-FP8 --port 8000`     |
| Audio                  | `http://localhost:8006` | `vllm serve openai/whisper-large-v3-turbo --port 8006`     |
| Embeddings             | `http://localhost:8007` | `vllm serve Qwen/Qwen3-Embedding-0.6B --port 8007`         |

---

## Configuration

Providers are added in Settings with **Add provider**. You can add as many OpenAI-compatible services as you like, each with a base URL and an optional API key. A service has to accept requests from a browser.

API keys stay in the open tab unless you choose to remember them in the browser.

Defaults come from these variables when the frontend is built. For `npm run dev` or `npm run build`, put them in `.env.local`. For Docker, set the addresses in your shell or in `.env`, then run `docker compose build`. The Docker build does not take keys.

Every `NEXT_PUBLIC_` value ends up in the page that visitors download, so set keys this way only on your own computer.

| Variable                                                                                              | Purpose                                                      |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `NEXT_PUBLIC_DEPLOYMENT_MODE`                                                                         | `local` or `cloud`. Without it, the app goes by its address. |
| `NEXT_PUBLIC_OLLAMA_URL`, `NEXT_PUBLIC_DOCLING_URL`, `NEXT_PUBLIC_CHROMA_URL`, `NEXT_PUBLIC_FAISS_URL` | Server addresses                                             |
| `NEXT_PUBLIC_VLLM_URL`, `NEXT_PUBLIC_VLLM_AUDIO_URL`, `NEXT_PUBLIC_VLLM_EMBEDDINGS_URL`               | vLLM addresses                                               |
| `NEXT_PUBLIC_OPENROUTER_API_KEY`, `NEXT_PUBLIC_VOYAGEAI_API_KEY`, `NEXT_PUBLIC_COHERE_API_KEY`        | Model provider keys                                          |
| `NEXT_PUBLIC_GEMINI_API_KEY`, `NEXT_PUBLIC_OPENAI_API_KEY`, `NEXT_PUBLIC_ANTHROPIC_API_KEY`, `NEXT_PUBLIC_MISTRAL_API_KEY`, `NEXT_PUBLIC_HF_TOKEN`, `NEXT_PUBLIC_FIREWORKS_API_KEY` | Model provider keys |
| `NEXT_PUBLIC_CUSTOM_URL`, `NEXT_PUBLIC_CUSTOM_NAME`, `NEXT_PUBLIC_CUSTOM_API_KEY` | One OpenAI-compatible service |
| `NEXT_PUBLIC_PINECONE_API_KEY`, `NEXT_PUBLIC_CHROMA_API_KEY`, `NEXT_PUBLIC_MONGODB_URI`               | Database keys                                                |
| `NEXT_PUBLIC_CHROMA_TENANT`, `NEXT_PUBLIC_CHROMA_DATABASE`                                            | Chroma Cloud tenant and database                             |
| `CHROMA_ALLOWED_HOSTS`                                                                                | Other Chroma hosts the server may contact, separated by commas. Read at runtime. |
