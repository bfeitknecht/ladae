{
  description = "chauf static shops";
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  outputs = { self, nixpkgs }: {
    templates.default = {
      path = ./template;
      description = "An artist shop for chauf";
    };
    devShells = nixpkgs.lib.genAttrs [ "aarch64-darwin" "aarch64-linux" "x86_64-linux" ] (
      system:
      let
        pkgs = nixpkgs.legacyPackages.${system};
      in
      {
        default = pkgs.mkShellNoCC {
          packages = with pkgs; [
            bun
            imagemagick
            uv
            ruff
            prettier
            eslint
            nixfmt
          ];
        };
      }
    );
  };
}
