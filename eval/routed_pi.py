"""RoutedPi: harbor's Pi agent with the routed plugin mounted as its extension.

Subclasses harbor.agents.installed.pi.Pi (Harbor 0.28.0):
- build_cli_flags() appends `--extension <remote>/plugin/src/index.ts`, so every
  Pi run inside the task container boots with the router attached;
- install() uploads plugin/src, policy/ and prices/ into the container and
  npm-installs the plugin's dependencies;
- ROUTED_ENGINE (rules | jev) picks the decision engine at run time.

Config A and B (pinned models) run through plain harbor Pi; only Best uses
RoutedPi. Versions this file is written against (README pins):
Harbor 0.28.0, Pi @earendil-works/pi-coding-agent 1.6.1.
"""

from __future__ import annotations

import os
import shlex
from pathlib import Path

from harbor.agents.installed.pi import Pi

REPO = Path(__file__).resolve().parents[1]
REMOTE_ROOT = Path("/tmp/routed-harness")
EXTENSION = REMOTE_ROOT / "plugin" / "src" / "index.ts"
PACKAGE_FILES = ("plugin/package.json", "plugin/tsconfig.json")
SOURCE_DIRS = ("plugin/src", "policy", "prices")


def _load_dotenv(path: Path | None = None) -> dict[str, str]:
    """Minimal .env reader (values never logged)."""
    env_file = path or REPO / ".env"
    out: dict[str, str] = {}
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                name, value = line.split("=", 1)
                out[name.strip()] = value.strip()
    return out


def routed_env() -> dict[str, str]:
    """The plugin's runtime env: engine choice plus every provider key present.

    Real environment variables win over .env, so CI can override without
    touching the file.
    """
    dotenv = _load_dotenv()
    env = {"ROUTED_ENGINE": os.environ.get("ROUTED_ENGINE") or dotenv.get("ROUTED_ENGINE") or "rules"}
    for name in ("GEMINI_API_KEY", "OPENROUTER_API_KEY", "ZAI_API_KEY"):
        value = os.environ.get(name) or dotenv.get(name)
        if value:
            env[name] = value
    return env


class RoutedPi(Pi):
    """Pi with the router mounted: both pool models reachable in one session.

    The agent's model (config-best.yaml) is the STRONG side; the CHEAP side is
    added as a second custom provider so the extension's pi.setModel can switch
    mid-session. The cheap key rides the same env the primary key uses
    (resolve_model_connection_config -> access.env -> the pi process).
    """

    CHEAP_PROVIDER_KEY = "routed-cheap"          # namespace inside Pi's models.json
    STRONG_PROVIDER_KEY = "harbor-endpoint"      # harbor's custom-provider namespace

    # Our install fetches nvm + Node 22 + Pi over the network; harbor's 360 s
    # default is too tight when the registry is slow (smoke-b1 died to it).
    DEFAULT_SETUP_TIMEOUT_SEC = 900.0

    @classmethod
    def _cheap_pool(cls) -> dict[str, str]:
        """Cheap-side endpoints from the environment (mirrors config-best.yaml).

        Pool history (evidence in FAILURES.md): Google's direct endpoint 404s
        gemini-2.5-flash-lite for new API keys; via OpenRouter it served ~30-40%
        empty finishes on large agent payloads (smoke-b4/b5, replayed from the
        host). qwen/qwen3-30b-a3b via OpenRouter was clean 5/5 on the same
        payload — same price tier, ratio 0.697/0.12 = 5.81x (>= 3x rule).
        """
        import os
        return {
            "id": os.environ.get("ROUTED_CHEAP_MODEL_ID", "qwen/qwen3-30b-a3b"),
            "base_url": os.environ.get("ROUTED_CHEAP_BASE_URL", "https://openrouter.ai/api/v1"),
            "api_key_env": os.environ.get("ROUTED_CHEAP_KEY_ENV", "OPENROUTER_API_KEY"),
        }

    @classmethod
    def resolve_model_connection_config(cls, model_name, resolve_env, **options):
        import dataclasses

        conn = super().resolve_model_connection_config(model_name, resolve_env, **options)
        cheap = cls._cheap_pool()
        value = os.environ.get(cheap["api_key_env"])
        if value and getattr(conn, "env", None):
            conn = dataclasses.replace(conn, env={**dict(conn.env), cheap["api_key_env"]: value})
        return conn

    def _build_custom_models_json(self, access, model_id):
        base = super()._build_custom_models_json(access, model_id)
        if base is None:
            return base
        cheap = self._cheap_pool()
        if os.environ.get(cheap["api_key_env"]) and model_id != cheap["id"]:
            # Best runs: the cheap side joins as a second provider so the
            # extension's pi.setModel can switch mid-session. (B runs already
            # have the cheap model as the primary — no duplicate entry.)
            base["providers"][self.CHEAP_PROVIDER_KEY] = {
                "baseUrl": cheap["base_url"],
                "apiKey": f"${cheap['api_key_env']}",
                "api": "openai-completions",
                "models": [{"id": cheap["id"]}],
            }
        # Google's OpenAI-compat endpoint rejects OpenAI-only request fields Pi
        # sends by default — smoke-b2 died to 400 'Unknown name "store"'. The
        # documented fix is the model-level compat flag (Pi docs,
        # models-configuration.md: supportsStore, "verified differences ...").
        for prov in base["providers"].values():
            for model in prov.get("models", []):
                if model.get("id") == cheap["id"]:
                    model.setdefault("compat", {})["supportsStore"] = False
        return base

    def build_cli_flags(self) -> str:
        # The router extension is mounted ONLY for Best runs (ROUTED_MOUNT=1);
        # pinned A/B runs use this class purely for its corrected install.
        if os.environ.get("ROUTED_MOUNT") != "1":
            return super().build_cli_flags()
        return f"{super().build_cli_flags()} --extension {shlex.quote(EXTENSION.as_posix())}".strip()

    async def install(self, environment) -> None:
        # harbor 0.28.0's nvm snippet forces NVM_DIR="$HOME/.nvm" AFTER the
        # installer may have honored the image's NVM_DIR/XDG_CONFIG_HOME, so on
        # images like this dataset's, nvm lands in /workspace/.config/nvm and
        # both install and run() fail to source it. We install nvm where
        # harbor's own snippets look ($HOME/.nvm), then Pi, then our sources.
        await self.ensure_system_dependencies(environment, ("curl",))
        version_spec = f"@{self._version}" if self._version else "@latest"
        await self.exec_as_agent(
            environment,
            command=(
                "set -euo pipefail; "
                'export NVM_DIR="$HOME/.nvm"; '
                'mkdir -p "$NVM_DIR" && '  # install.sh refuses if NVM_DIR is set but missing
                "curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.2/install.sh "
                # METHOD=script: tarball via curl, not a git clone — the clone's
                # GnuTLS path died transiently in-container (smoke-b6)
                '| env -u NODE_VERSION NVM_DIR="$NVM_DIR" METHOD=script bash && '
                '. "$NVM_DIR/nvm.sh" && '
                "nvm install 22 && nvm alias default 22 && npm -v && "
                f"npm install -g --ignore-scripts {self._package_name()}{version_spec} && "
                "pi --version"
            ),
        )
        if os.environ.get("ROUTED_MOUNT") == "1":
            dirs = " ".join(shlex.quote((REMOTE_ROOT / p).as_posix()) for p in SOURCE_DIRS)
            await self.exec_as_agent(environment, command=f"mkdir -p {dirs}")
            for path in SOURCE_DIRS:
                await environment.upload_dir(REPO / path, (REMOTE_ROOT / path).as_posix())
            for path in PACKAGE_FILES:
                await environment.upload_file(REPO / path, (REMOTE_ROOT / path).as_posix())
