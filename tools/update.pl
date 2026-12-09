#!/usr/bin/env perl
# Fetches live meta data and writes live.js (window.TFT_LIVE = {...}).
#   - TFT Academy comp tier list   (https://tftacademy.com/api/tierlist/comps?set=N)
#   - op.gg meta comps + stats     (https://op.gg/tft/meta-trends/comps)
# Usage: perl tools/update.pl [set number, default 19] > live.js.new
# Needs only core Perl + curl. If a source fails, that part is copied from the existing live.js,
# so a bad fetch never wipes good data. Exit code 1 only if BOTH sources fail.
use strict; use warnings; use utf8; use JSON::PP; use FindBin;
binmode STDERR, ':encoding(UTF-8)';

my $SET = shift // 19;
my $UA  = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
my $J   = JSON::PP->new->canonical->utf8;

sub fetch {
  my $url = shift;
  for my $try (1, 2) {
    sleep($try == 1 ? 2 : 10);    # be polite: space requests out, wait longer before the retry
    my $out = `curl -sSL --compressed --max-time 60 -A "$UA" -H "Accept-Language: en-US,en;q=0.9" "$url"`;
    return $out if $? == 0 && length($out) > 1000;
  }
  return;
}
sub warnf { print STDERR @_, "\n" }

# ---------- previous data (fallback) ----------
my $prev = {};
if (open my $h, '<:raw', "$FindBin::Bin/../live.js") {
  local $/; my $t = <$h>; $t =~ s/^\s*window\.TFT_LIVE\s*=\s*//; $t =~ s/;\s*$//;
  $prev = eval { $J->decode($t) } || {};
}

# ---------- TFT Academy ----------
sub academy {
  my $raw = fetch("https://tftacademy.com/api/tierlist/comps?set=$SET") or return;
  my $d = eval { $J->decode($raw) } or return;
  my @out;
  for my $g (@{ $d->{guides} || [] }) {
    next if defined $g->{isPublic} && !$g->{isPublic};
    next unless $g->{tier} && @{ $g->{finalComp} || [] };
    push @out, {
      title => $g->{title}, tier => $g->{tier}, style => $g->{style} // '', difficulty => $g->{difficulty} // '',
      url   => $g->{compSlug} ? "https://tftacademy.com/tierlist/comps/$g->{compSlug}" : 'https://tftacademy.com/tierlist/comps',
      main  => ($g->{mainChampion} || {})->{apiName} // '',
      order => $g->{displayIndex} // 999,
      # pos = board hex 0-27 (row-major, row 0 = front row, row 3 = back row)
      units => [ map { { id => $_->{apiName}, stars => $_->{stars} // 2, items => $_->{items} || [],
                         (defined $_->{boardIndex} ? (pos => $_->{boardIndex} + 0) : ()) } } @{ $g->{finalComp} } ],
      early => [ map { $_->{apiName} } @{ $g->{earlyComp} || [] } ],
      augments => [ map { $_->{apiName} } grep { !$_->{disabled} } @{ $g->{augments} || [] } ],
      tip => $g->{augmentsTip} // '',
      # flex units: add these when you level up / late-game upgrades
      flex => do {
        my %in = map { $_->{apiName} => 1 } @{ $g->{finalComp} };
        my (%seen, @f);
        for ([ level => $g->{levelUpUnits} ], [ cap => $g->{maxCap} ]) {
          my ($kind, $list) = @$_;
          for my $u (@{ $list || [] }) { next if !$u->{apiName} || $in{ $u->{apiName} } || $seen{ $u->{apiName} }++; push @f, { id => $u->{apiName}, kind => $kind } }
        }
        \@f;
      },
    };
  }
  my %rank = (S => 0, A => 1, B => 2, C => 3, D => 4, X => 5);
  @out = sort { ($rank{ $a->{tier} } // 9) <=> ($rank{ $b->{tier} } // 9) || $a->{order} <=> $b->{order} } @out;
  return @out ? \@out : undef;
}

# ---------- op.gg ----------
# The page embeds a React Server Components payload. Comps reference champions/items by index into
# lookup tables elsewhere in the payload, so we try every candidate table and keep the one that
# agrees with each comp's own unit list (labDeckId). That survives op.gg reshuffling the page.
my $s;
sub balanced {
  my ($pos) = @_; my ($d, $q, $esc) = (0, 0, 0); my ($BS, $Q) = (chr 92, chr 34);
  for (my $i = $pos; $i < length $s; $i++) {
    my $c = substr($s, $i, 1);
    if ($q) { if ($esc) { $esc = 0 } elsif ($c eq $BS) { $esc = 1 } elsif ($c eq $Q) { $q = 0 } next }
    if ($c eq $Q) { $q = 1 } elsif ($c eq '[' || $c eq '{') { $d++ }
    elsif ($c eq ']' || $c eq '}') { $d--; return substr($s, $pos, $i - $pos + 1) if !$d }
  }
  return;
}
sub tables {
  my ($key) = @_; my @t; my $pos = 0;
  while (($pos = index($s, "\"$key\":[{", $pos)) >= 0) {
    my $raw = balanced($pos + length("\"$key\":")); $pos++;
    my $a = $raw && eval { JSON::PP->new->decode($raw) };
    push @t, $a if $a && ref $a eq 'ARRAY' && @$a;
  }
  return @t;
}
# Unlock requirements: op.gg champion entries carry "unlock": ["Unlock level: 7 <condition>"].
# Collected from every op.gg page we load; English in {text}, Chinese in {textZh}.
my %UNLOCK;
sub grabUnlocks {
  my ($lang) = @_;
  for my $t (tables('champions')) {
    for my $c (@$t) {
      next unless ref $c eq 'HASH' && $c->{key} && ref $c->{unlock} eq 'ARRAY' && @{ $c->{unlock} };
      my $txt = join ' ', @{ $c->{unlock} };
      $txt =~ s/\\n|\n/ · /g; $txt =~ s/\s{2,}/ /g;
      my $lvl;
      $lvl = $1 if $txt =~ s/^\s*(?:Unlock level:|解锁等级：)\s*(\d+)\s*//;
      my $u = $UNLOCK{ $c->{key} } //= {};
      $u->{lvl} //= $lvl + 0 if defined $lvl;
      $u->{ $lang eq 'zh_CN' ? 'textZh' : 'text' } //= $txt;
    }
  }
}

sub opgg {
  my $lang = shift // '';    # '' = English, 'zh_CN' = Simplified Chinese
  my $raw = fetch('https://op.gg/tft/meta-trends/comps' . ($lang ? "?hl=$lang" : '')) or return;
  utf8::decode($raw);        # work on characters so Chinese text survives
  $s = $raw; $s =~ s/\\"/"/g;
  grabUnlocks($lang);
  my $ci = index($s, '"comps":[{"id"'); return if $ci < 0;
  my $comps = eval { JSON::PP->new->decode(balanced($ci + 8)) } or return;
  my $meta = {};
  if ((my $mi = index($s, '"metadata":{', $ci)) > 0) { $meta = eval { JSON::PP->new->decode(balanced($mi + 11)) } || {} }

  # champion table: best agreement with labDeckId unit lists
  my ($champs, $best) = (undef, -1);
  for my $t (grep { @$_ >= 40 && $_->[0]{key} } tables('champions')) {
    my $hit = 0;
    for my $c (@$comps) {
      my %want = map { lc($_) => 1 } split /-/, ($c->{labDeckId} // '');
      $hit += grep { $want{ lc($t->[ $_->{champion} ]{key} // '') } } @{ $c->{units} };
    }
    ($champs, $best) = ($t, $hit) if $hit > $best;
  }
  return unless $champs && $best > @$comps;    # need clearly better than chance
  # item table: the one that covers every index used and has names
  my $maxi = 0;
  for my $c (@$comps) { for my $u (@{ $c->{units} }) { $maxi = $_ > $maxi ? $_ : $maxi for @{ $u->{items} } } }
  my ($items) = grep { @$_ > $maxi && $_->[0]{name} && $_->[0]{key} } tables('items');
  return unless $items;

  my @out;
  for my $c (@$comps) {
    my $st = $c->{stats} || {};
    next if $st->{smallSample};
    push @out, {
      name => $c->{name}, tier => $st->{tier} // '', avg => $st->{avgPlacement}, top4 => $st->{top4Rate},
      win => $st->{winRate}, pick => $st->{pickRate}, games => $st->{count}, level => $c->{level}, reroll => $c->{isReroll} ? 1 : 0,
      # augments / emblems this comp is built around ("requirement badges" on op.gg)
      req => [ map { { type => $_->{type}, key => $_->{key}, name => $_->{name} } } grep { $_->{key} } @{ $c->{requirementBadges} || [] } ],
      units => [ map { { id => $champs->[ $_->{champion} ]{key}, star => $_->{star}, role => $_->{role},
                         items => [ map { $items->[$_]{key} } @{ $_->{items} } ] } } @{ $c->{units} } ],
      flex  => [ grep { $_ } map { $champs->[ $_->{champion} ]{key} } @{ $c->{flexUnits} || [] } ],
    };
  }
  my %itemInfo = map { $_->{key} => { name => $_->{name}, icon => $_->{imageUrl},
      components => [ map { { key => $_->{key}, name => $_->{name}, icon => $_->{imageUrl} } } @{ $_->{componentItems} || [] } ] } }
    grep { $_->{key} } @$items;
  my %unitInfo;
  for my $u (@$champs) {
    next unless $u->{key};
    my $ab = $u->{ability} || {};
    (my $desc = $ab->{description} // '') =~ s/%i:[^%]+%//g;
    $desc =~ s/\\n/\n/g; $desc =~ s/<[^>]+>//g;
    $desc =~ s/(^|\s)\?(?=\s)//mg;    # icon placeholders that render as "?"
    $desc =~ s/\s*\([^()]*\?\)//g;      # live counters like "(Total Increase: ?)" have no value outside the game
    $desc =~ s/ {2,}/ /g;
    $unitInfo{ $u->{key} } = { name => $u->{name}, cost => $u->{cost}, range => ($u->{combatStats} || {})->{range},
      ability => { name => $ab->{name} // '', desc => $desc }, icon => $u->{imageUrl} // '' };
  }
  # trait breakpoints, by trait name (any table whose entries have styleEffects)
  my %traitBp;
  for my $t (tables('traits')) {
    for my $tr (@$t) {
      next unless $tr->{name} && ref $tr->{styleEffects} eq 'ARRAY' && @{ $tr->{styleEffects} };
      $traitBp{ $tr->{name} } //= [ map { $_->{minUnits} } @{ $tr->{styleEffects} } ];
    }
  }
  return { comps => \@out, items => \%itemInfo, units => \%unitInfo, traitBp => \%traitBp,
           patch => $meta->{currentPatch} // '', games => $meta->{gameCount}, dataUpdated => $meta->{updatedAt} // '' };
}

# ---------- op.gg unit stats ----------
# /tft/meta-trends/champion lists every unit with games, wins, top-4s and average placement.
# op.gg gives no total board count, so play rate = games / (sum of all unit games / average board size).
sub opggUnitStats {
  my ($avgBoard) = @_;
  my $raw = fetch('https://op.gg/tft/meta-trends/champion') or return;
  utf8::decode($raw);
  $s = $raw; $s =~ s/\\"/"/g;
  grabUnlocks('');
  my ($best);
  for my $t (tables('champions')) {
    my @ok = grep { $_->{key} && defined $_->{totalCount} && defined $_->{avgPlacement} } @$t;
    $best = \@ok if @ok > 40 && (!$best || @ok > @$best);
  }
  return unless $best;
  my $sum = 0; $sum += $_->{totalCount} for @$best;
  my $boards = $sum / ($avgBoard || 8.5);
  my %out = map { $_->{key} => { games => $_->{totalCount}, avg => $_->{avgPlacement}, win => $_->{winRate},
                                 top4 => $_->{top4Rate}, pick => $boards ? $_->{totalCount} / $boards : 0 } } @$best;
  # per-unit item stats ("recommendations"): how often each unit builds an item, and how it places with it.
  # pick = games with the item / all games of the unit.
  my %items;
  for my $t (tables('recommendations')) {
    for my $r (@$t) {
      next unless $r->{characterId} && ref $r->{itemNames} eq 'ARRAY' && @{ $r->{itemNames} } == 1 && $r->{totalChampionCount};
      push @{ $items{ $r->{characterId} } }, { key => $r->{itemNames}[0], pick => $r->{itemCount} / $r->{totalChampionCount},
        avg => $r->{avgPlacement}, top4 => $r->{top4Rate}, win => $r->{winRate}, games => $r->{itemCount} };
    }
  }
  for my $k (keys %items) {
    my %seen;
    $items{$k} = [ grep { !$seen{ $_->{key} }++ } sort { $b->{pick} <=> $a->{pick} } @{ $items{$k} } ];
    splice @{ $items{$k} }, 10 if @{ $items{$k} } > 10;    # top 10 per unit is plenty
  }
  return { units => \%out, boards => int $boards, items => \%items };
}

# ---------- op.gg radiant + artifact items ----------
# /tft/meta-trends/item lists every item with its stats and the units it is most built on.
# We keep radiant and artifact items per unit (name, icon, games, win, avg place); the site shows
# only the ones that place clearly better than that unit normally does.
sub opggSpecialItems {
  my $raw = fetch('https://op.gg/tft/meta-trends/item') or return;
  utf8::decode($raw);
  $s = $raw; $s =~ s/\\"/"/g;
  my (%info, %byUnit);
  for my $t (tables('items')) {
    for my $it (@$t) {
      my $k = $it->{key} // ''; next unless $k =~ /Radiant|Artifact/;
      if ($it->{name}) { $info{$k} = { name => $it->{name}, icon => $it->{imageUrl} // '', cat => ($k =~ /Artifact/ ? 'artifact' : 'radiant') } }
      for my $c (@{ $it->{champions} || [] }) {
        next unless $c->{characterId} && ($c->{totalCount} // 0) >= 150;
        push @{ $byUnit{ $c->{characterId} } }, { key => $k, games => $c->{totalCount}, win => $c->{winRate}, avg => $c->{avgPlacement}, top4 => $c->{top4Rate} };
      }
    }
  }
  return %byUnit ? { units => \%byUnit, info => \%info } : undef;
}

# ---------- op.gg augment tiers ----------
# Riot's match data has no augments this set, so op.gg publishes no augment win/pick rates;
# it does publish its own S-D tier per augment and the rarity (silver / gold / prismatic).
sub opggAugments {
  my $raw = fetch('https://op.gg/tft/meta-trends/augments') or return;
  $s = $raw; $s =~ s/\\"/"/g;
  my %out;
  for my $t (tables('augments')) {
    for my $a (@$t) {
      next unless $a->{key};
      $out{ $a->{key} }{op} = $a->{opTier} if $a->{opTier};
      $out{ $a->{key} }{rarity} = $a->{tier} if $a->{tier} && $a->{tier} =~ /^(silver|gold|prismatic)$/;
    }
  }
  return %out ? \%out : undef;
}

# ---------- assemble ----------
my $ac = academy();
my $op = opgg();
if ($op) {
  # Chinese ability names/text for the 中文 toggle (optional: falls back to the previous run, then English)
  my $zh = opgg('zh_CN');
  my $prevUnits = ($prev->{opgg} || {})->{units} || {};
  for my $k (keys %{ $op->{units} }) {
    my $ab = $zh ? ($zh->{units}{$k} || {})->{ability} : ($prevUnits->{$k} || {})->{abilityZh};
    $op->{units}{$k}{abilityZh} = $ab if $ab && $ab->{name};
  }
  warnf("op.gg (中文): ", $zh ? "ok" : "FAILED (kept previous Chinese ability text)");
}
warnf("TFT Academy: ", $ac ? scalar(@$ac) . " comps" : "FAILED (keeping previous)");
warnf("op.gg: ", $op ? scalar(@{ $op->{comps} }) . " comps, " . scalar(keys %{ $op->{units} }) . " units" : "FAILED (keeping previous)");
exit 1 if !$ac && !$op && !%$prev;

my $avgBoard = 8.5;
if ($op && @{ $op->{comps} }) { my $n = 0; $n += @{ $_->{units} } for @{ $op->{comps} }; $avgBoard = $n / @{ $op->{comps} } }
my $us = opggUnitStats($avgBoard);
my $as = opggAugments();
my $sp = opggSpecialItems();
warnf("op.gg radiant/artifact items: ", $sp ? scalar(keys %{ $sp->{info} }) . " items on " . scalar(keys %{ $sp->{units} }) . " units" : "FAILED (keeping previous)");
warnf("op.gg unit stats: ", $us ? scalar(keys %{ $us->{units} }) . " units (~$us->{boards} boards)" : "FAILED (keeping previous)");
warnf("op.gg augment tiers: ", $as ? scalar(keys %$as) . " augments" : "FAILED (keeping previous)");

my @t = gmtime; my $now = sprintf '%04d-%02d-%02dT%02d:%02d:%02dZ', $t[5] + 1900, $t[4] + 1, @t[3, 2, 1, 0];
my $live = {
  set       => $SET,
  updatedAt => $now,
  academy   => $ac // $prev->{academy} // [],
  academyUpdated => $ac ? $now : ($prev->{academyUpdated} // ''),
  opgg      => $op // $prev->{opgg} // {},
  opggUpdated => $op ? $now : ($prev->{opggUpdated} // ''),
  unitStats => $us // $prev->{unitStats} // {},
  augStats  => $as // $prev->{augStats} // {},
  special   => $sp // $prev->{special} // {},
  unlocks   => (%UNLOCK ? { %{ $prev->{unlocks} || {} }, %UNLOCK } : ($prev->{unlocks} // {})),
};
warnf("unlock requirements: ", scalar(keys %{ $live->{unlocks} }), " units");
print 'window.TFT_LIVE = ', $J->encode($live), ";\n";
exit(($ac && $op) ? 0 : 2);   # 2 = partial update (still written)
