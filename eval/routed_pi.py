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

    @classmethod
    def _cheap_pool(cls) -> dict[str, str]:
        """Cheap-side endpoints from the environment (mirrors config-best.yaml)."""
        import os
        return {
            "id": os.environ.get("ROUTED_CHEAP_MODEL_ID", "gemini-2.5-flash-lite"),
            "base_url": os.environ.get("ROUTED_CHEAP_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai"),
            "api_key_env": os.environ.get("ROUTED_CHEAP_KEY_ENV", "GEMINI_API_KEY"),
        }

    @classmethod
    def resolve_model_connection_config(cls, model_name, resolve_env, **options):
        conn = super().resolve_model_connection_config(model_name, resolve_env, **options)
        cheap = cls._cheap_pool()
        extra_env = {}
        value = (resolve_env or {}).get(cheap["api_key_env"]) or os.environ.get(cheap["api_key_env"])
        if value:
            # resolve_env entries are (source, value) pairs; pass the raw value through.
            extra_env[cheap["api_key_env"]] = value[1] if isinstance(value, tuple) else value
        if getattr(conn, "env", None) is not None:
            conn.env = {**dict(conn.env), **extra_env}
        return conn

    def _build_custom_models_json(self, access, model_id):
        base = super()._build_custom_models_json(access, model_id)
        if base is None:
            return base
        cheap = self._cheap_pool()
        if not os.environ.get(cheap["api_key_env"]):
            # Pinned A/B runs carry no cheap key: no second provider entry.
            return base
        base["providers"][self.CHEAP_PROVIDER_KEY] = {
            "baseUrl": cheap["base_url"],
            "apiKey": f"${cheap['api_key_env']}",
            "api": "openai-completions",
            "models": [{"id": cheap["id"]}],
        }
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
                "curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.2/install.sh "
                '| env -u NODE_VERSION NVM_DIR="$NVM_DIR" bash && '
                '\\"$NVM_DIR/nvm.sh\\" && '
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
