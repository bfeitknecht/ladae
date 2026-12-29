{
  # The tools for this repository: `nix develop`, or direnv (`.envrc`).
  description = "ladae: shops and portfolios for artists";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  };

  outputs =
    { nixpkgs, ... }:
    let
      systems = [
        "aarch64-darwin"
        "aarch64-linux"
        "x86_64-linux"
      ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
      # One formatter per file type (treefmt.toml). `nix fmt`, `just fmt`, CI
      # and Zed's format on save all run this, so the output is the same.
      treefmt =
        pkgs:
        pkgs.writeShellApplication {
          name = "treefmt";
          runtimeInputs = [
            pkgs.nixfmt
            pkgs.prettier
            pkgs.taplo
            pkgs.just
            pkgs.ruff
          ];
          text = ''exec ${pkgs.lib.getExe pkgs.treefmt} "$@"'';
        };
      # The `ladae` command: `just install`, or `nix run`.
      ladae =
        pkgs:
        let
          inherit (pkgs.lib) fileset;
          # The packages are plain JavaScript: one hash for all systems.
          modules = pkgs.stdenvNoCC.mkDerivation {
            name = "ladae-modules";
            src = fileset.toSource {
              root = ./.;
              fileset = fileset.unions [
                ./package.json
                ./bun.lock
              ];
            };
            nativeBuildInputs = [ pkgs.bun ];
            buildPhase = "HOME=$TMPDIR bun install --production --frozen-lockfile";
            installPhase = "mv node_modules $out";
            dontFixup = true;
            outputHashMode = "recursive";
            # After a change of bun.lock: set it to pkgs.lib.fakeHash, run `nix build`, copy the new hash.
            outputHash = "sha256-EDJH4u1CmfpRuynVjNFEGMNpY2XTPTgrO05FJN9Afpw=";
          };
          source = fileset.toSource {
            root = ./.;
            fileset = fileset.unions [
              ./package.json
              ./src
              ./template
              ./tsconfig.json
              ./web
            ];
          };
        in
        pkgs.runCommand "ladae" { nativeBuildInputs = [ pkgs.makeWrapper ]; } ''
          mkdir -p $out/lib/ladae
          cp -r ${source}/. $out/lib/ladae
          chmod u+w $out/lib/ladae
          ln -s ${modules} $out/lib/ladae/node_modules
          makeWrapper ${pkgs.lib.getExe pkgs.bun} $out/bin/ladae \
            --add-flags $out/lib/ladae/src/cli.ts \
            --prefix PATH : ${
              pkgs.lib.makeBinPath [
                pkgs.git
                pkgs.imagemagick
                pkgs.uv
              ]
            }
        '';
    in
    {
      packages = forAllSystems (pkgs: {
        default = ladae pkgs;
      });
      devShells = forAllSystems (pkgs: {
        default = pkgs.mkShellNoCC {
          packages = [
            (treefmt pkgs)
            pkgs.just
            pkgs.bun
            pkgs.git
            pkgs.imagemagick
            pkgs.jq
            pkgs.oxlint
            pkgs.ruff
            pkgs.uv
          ];
        };
      });
      formatter = forAllSystems treefmt;
    };
}
