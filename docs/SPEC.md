# Spec

What the owner asked for, in the order it was asked. Later items override earlier ones.

1. A Node.js app in TypeScript, with a folder structure that is standard practice for Node.js apps.
2. Runs Unsloth's quantized Qwen 4 locally with llama.cpp, optimized for an RTX 3070 (8 GB) and 32 GB of DDR4.
3. A locally built harness that uses the Claude Agent SDK.
4. Caching that saves context window, context compression, and a context window sized for this hardware.
5. The user can pick a folder. The model can browse it and read and write files in it.
6. The model can fetch web pages and scrape websites.
7. When scraping, the app asks which drive to save to. The model can then search that drive's saved content,
   and the most frequently used content is cached.
8. The `mattpocock-skills@claude-plugins-official` plugin is installed in the project.
9. Work is committed with git and pushed to a GitHub repo named "local ai qwen harness".
   The model lives in the project folder but is ignored by git.
10. The interface is a chat window that looks similar to the Jan app. It opens directly on the chat with a
    "Welcome" message, with no opening scene.
11. The model can see files the user uploads.
12. ESLint with generally used TypeScript and Node.js rules.
13. `npm start` runs the app.
14. Features are tested in the running app, with visuals.
