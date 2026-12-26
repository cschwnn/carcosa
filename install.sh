#!/bin/sh
# Installs Carcosa, or updates it:
#   curl -fsSL https://raw.githubusercontent.com/aksiere/carcosa/main/install.sh | sh
#
# CARCOSA_DIR is where it goes, CARCOSA_SOURCE another archive to take it from.

set -eu

say() { printf '%s\n' "$*"; }
fail() { printf '%s\n' "$*" >&2; exit 1; }

again() {
	tries=$1
	shift
	while ! "$@"; do
		tries=$((tries - 1))
		[ "$tries" -gt 0 ] || return 1
		sleep 2
	done
}

get() { again 3 curl -fsSL --connect-timeout 20 --retry 2 "$1" -o "$2"; }
get_bun() { bash "$temp/bun.sh" </dev/null; }

# All in functions, so that half a download does nothing.
main() {
	[ "$(uname -s)" = Darwin ] || fail 'This installer is for macOS.'
	[ "$(id -u)" != 0 ] || fail 'Run this as yourself, without sudo.'

	dir=${CARCOSA_DIR:-$HOME/.carcosa}
	source=${CARCOSA_SOURCE:-https://github.com/aksiere/carcosa/archive/refs/heads/main.tar.gz}
	bin=$HOME/.local/bin
	command=$bin/carcosa

	case $dir in /*) ;; *) fail 'CARCOSA_DIR has to be a full path.' ;; esac
	mkdir -p "$(dirname "$dir")"
	dir=$(cd "$(dirname "$dir")" && pwd -P)/$(basename "$dir") # the way Carcosa itself sees it
	new=$(dirname "$dir")/.$(basename "$dir" | sed 's/^\.//').new
	old=$(dirname "$dir")/.$(basename "$dir" | sed 's/^\.//').old
	if [ -e "$dir" ] && [ ! -f "$dir/.installed" ]; then
		fail "$dir is already there and isn’t an installed Carcosa. Move it, or set CARCOSA_DIR to another folder."
	fi
	if [ -e "$command" ] && ! grep -q '^# Made by Carcosa' "$command"; then
		fail "$command is already there and isn’t Carcosa’s. Move it, then try again."
	fi
	# An update that was cut off between the two moves below.
	if [ ! -e "$dir" ] && [ -f "$old/.installed" ]; then mv "$old" "$dir"; fi

	temp=$(mktemp -d)
	trap 'rm -rf "$temp" "$new"' EXIT
	trap 'exit 1' INT TERM HUP

	find_bun
	if [ -z "$bun" ]; then
		say 'Installing Bun, which runs Carcosa…'
		get https://bun.sh/install "$temp/bun.sh" || fail 'Couldn’t download Bun.'
		again 2 get_bun || fail 'Couldn’t install Bun.'
		find_bun
		[ -n "$bun" ] || fail 'Bun was installed, but it isn’t where it should be. Open a new terminal and try again.'
	fi

	say 'Downloading Carcosa…'
	get "$source" "$temp/carcosa.tar.gz" || fail "Couldn’t download $source"
	rm -rf "$new"
	mkdir -p "$new"
	tar -xzf "$temp/carcosa.tar.gz" -C "$new" --strip-components 1 || fail 'The download is damaged. Try again.'
	[ -f "$new/scripts/carcosa.js" ] || fail 'The download isn’t Carcosa, or is too old a version.'

	# Built beside the old version, which stays as it was if anything goes wrong.
	say 'Building it…'
	(cd "$new" && "$bun" install --frozen-lockfile && "$bun" --bun run build) </dev/null >"$temp/log" 2>&1 || {
		tail -n 30 "$temp/log" >&2
		fail 'Couldn’t build it. If Bun is old, run “bun upgrade” and try again.'
	}
	commit=$(gzip -dc "$temp/carcosa.tar.gz" 2>/dev/null | dd bs=1024 count=1 2>/dev/null | LC_ALL=C tr -d '\000' | LC_ALL=C sed -n 's/.*comment=\([0-9a-f]\{40\}\).*/\1/p')
	"$bun" "$new/scripts/update.js" --seal "$commit"

	if [ -d "$dir" ]; then
		(cd / && "$bun" "$new/scripts/update.js" --put "$dir") || exit 1
		put_command
		say 'Carcosa is up to date. Run “carcosa” to open it.'
	else
		mv "$new" "$dir"
		put_command
		say 'Carcosa is installed.'
		add_to_path
	fi
}

find_bun() {
	bun=$(command -v bun || true)
	if [ -z "$bun" ] && [ -x "${BUN_INSTALL:-$HOME/.bun}/bin/bun" ]; then bun=${BUN_INSTALL:-$HOME/.bun}/bin/bun; fi
}

quoted() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; }

put_command() {
	mkdir -p "$bin"
	cat >"$command.part" <<-END
		#!/bin/sh
		# Made by Carcosa’s installer.
		bun=\$(command -v bun) || bun=\${BUN_INSTALL:-\$HOME/.bun}/bin/bun
		exec "\$bun" $(quoted "$dir/scripts/carcosa.js") "\$@"
	END
	chmod 755 "$command.part"
	mv "$command.part" "$command"
}

add_to_path() {
	case :$PATH: in *":$bin:"*) say 'Run “carcosa” to open it.'; return ;; esac
	line='export PATH="$HOME/.local/bin:$PATH"'
	case ${SHELL:-} in
		*/zsh) profile=${ZDOTDIR:-$HOME}/.zshrc ;;
		*/bash) profile=$HOME/.bash_profile ;;
		*) say "Add $bin to your PATH, then run “carcosa” to open it."; return ;;
	esac
	if ! grep -qsF "$line" "$profile"; then
		printf '\n%s\n' "$line" >>"$profile"
		say "Added ~/.local/bin to your PATH in $profile."
	fi
	say 'Open a new terminal and run “carcosa”. Or right here: ~/.local/bin/carcosa'
}

main "$@"
