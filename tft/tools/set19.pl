# Builds the Set 19 entry + global item catalog. Loaded by extract.pl.
use strict; use warnings; use utf8; use JSON::PP;

my $DD = 'https://ddragon.leagueoflegends.com/cdn/16.23.1/img';

sub _json { my $f = shift; local $/; open my $h, '<:raw', $f or die "$f: $!"; decode_json(<$h>)->{data} }
sub _lines { my $f = shift; local $/ = "\n"; open my $h, '<:encoding(UTF-8)', $f or die "$f: $!";
  map { chomp; s/\r$//; $_ } grep { !/^\s*(#|$)/ } <$h> }
sub _txt { my $t = shift // ''; $t =~ s/\r//g; $t =~ s/<br\s*\/?>/\n/gi; $t =~ s/<[^>]*>//g; $t =~ s/\n{3,}/\n\n/g; $t =~ s/^\s+|\s+$//g; $t }

sub set19 {
  my ($out, $dd, $dir) = @_;
  my $champ = _json("$dd/tft-champion.json");
  my $trait = _json("$dd/tft-trait.json");
  my $aug   = _json("$dd/tft-augments.json");
  my $item  = _json("$dd/tft-item.json");
  # Simplified Chinese names/descriptions (same ids), used by the 中文 toggle
  my %zh = map { my $f = $_; -f "$dd/zh_CN/$f.json" ? ($f => _json("$dd/zh_CN/$f.json")) : ($f => {}) }
    qw(tft-champion tft-trait tft-augments tft-item);
  my $zhName = sub { my ($f, $id) = @_; ($zh{$f}{$id} || {})->{name} };
  my %traitId = map { $_->{name} => $_->{id} } values %$trait;
  my $zhTrait = sub { my $n = shift; $traitId{$n} ? $zhName->('tft-trait', $traitId{$n}) : undef };

  # champion icons by display name (the two Akalis are told apart by id)
  # ids are Riot's (e.g. DA_Jax19) so op.gg / TFT Academy data can be matched to units
  my (%cicon, %cid);
  for my $c (values %$champ) {
    my $n = $c->{name};
    $n = 'Akali (K/DA)' if $c->{id} =~ /AkaliKDA/;
    $n = 'Akali (True Damage)' if $c->{id} =~ /Akali_TrueDamage/;
    $cicon{lc $n} = "$DD/tft-champion/$c->{image}{icon}";
    $cid{lc $n} = $c->{id};
  }
  my %ticon = map { lc($_->{name}) => "$DD/tft-trait/$_->{image}{full}" } values %$trait;

  my (%bp, @units, %used);
  for (_lines("$dir/traits.txt")) { my ($n, $b) = split /\|/; $bp{$n} = [split /,/, $b] }
  for (_lines("$dir/units.txt")) {
    my ($n, $cost, $tr, $role) = split /\|/;
    my @tr = split /,/, $tr; $used{$_} = 1 for @tr;
    my $id = $cid{lc $n} // do { (my $x = "S19_$n") =~ s/[^A-Za-z0-9_]+//g; warn "Set 19: no Riot id for $n\n"; $x };
    my $zn = $zhName->('tft-champion', $id);
    if ($zn && $n =~ /\((.+)\)$/) { $zn .= '（' . ($zhTrait->($1) // $1) . '）' }    # the two Akalis
    push @units, { id => $id, name => $n, cost => 0 + $cost, traits => \@tr, role => $role // '',
      icon => $cicon{lc $n} // '', range => 0, ability => { name => '', desc => '' }, ($zn ? (zh => $zn) : ()) };
  }
  warn "Set 19: no icon for $_->{name}\n" for grep { !$_->{icon} } @units;

  my @traits;
  for my $n (sort keys %used) {
    my @b = @{ $bp{$n} // [1] };
    my @bps = map { { n => 0 + $b[$_], s => (@b == 1 ? 4 : $_ == 0 ? 1 : $_ == $#b ? (@b >= 4 ? 5 : 4) : 3) } } 0 .. $#b;
    my @who = map { "$_->{name} ($_->{cost})" } grep { my $u = $_; grep { $_ eq $n } @{ $u->{traits} } } @units;
    my $zt = $zhTrait->($n);
    push @traits, { name => $n, icon => $ticon{lc $n} // '', bp => \@bps, sig => join('/', @b),
      desc => (@b == 1 ? 'Unique trait.' : ''), ($zt ? (zh => $zt) : ()) };
  }

  my (%seen, @augs);
  my %ok = map { $_->{name} => 1 } @traits;
  for my $a (sort { $a->{name} cmp $b->{name} || $a->{id} cmp $b->{id} } values %$aug) {
    next unless $a->{description};
    # same-name variants (e.g. silver/gold versions) become aliases so guides that cite either id still match
    if (my $first = $seen{ $a->{name} }) { push @{ $first->{alias} }, $a->{id}; next }
    my $desc = _txt($a->{description});
    next if $desc =~ /@/;    # unfilled template text
    my @at = grep { my $q = quotemeta $_; "$a->{name} $desc" =~ /\b$q\b/i } sort keys %ok;
    my $tier = 0;    # Data Dragon has no augment tiers
    my $za = $zh{'tft-augments'}{ $a->{id} };
    my $zdesc = $za ? _txt($za->{description}) : '';
    push @augs, { id => $a->{id}, name => $a->{name}, desc => $desc, icon => "$DD/tft-augment/$a->{image}{full}",
      tier => $tier, traits => \@at, alias => [],
      ($za && $za->{name} ? (zh => { name => $za->{name}, desc => ($zdesc =~ /@/ ? '' : $zdesc) }) : ()) };
    $seen{ $a->{name} } = $augs[-1];
  }

  unshift @{ $out->{sets} }, { id => 'TFTSet19', label => 'Set 19 (Prismatic Tour)', units => \@units, traits => \@traits, augments => \@augs };

  # global item catalog: completed combat items + components, by display name
  my %items;
  for my $i (values %$item) {
    next if $i->{id} =~ /Radiant|Artifact|Emblem|Ornn|Unique|Quest|Tactician|Heavenscale|IonicSpark19|Lucky|Masterwork|Reforger|Salvager|ZZRot|Chalice|Zekes|Shimmer|Support/;
    $items{ $i->{name} } = "$DD/tft-item/$i->{image}{full}";
  }
  $out->{items} = { %{ $out->{items} || {} }, %items };
  # English item name -> Chinese (all items, incl. emblems, so guide items translate too)
  my %itemZh;
  my %itemZhId;
  for my $i (values %$item) {
    my $z = $zhName->('tft-item', $i->{id}) or next;
    $itemZh{ $i->{name} } = $z; $itemZhId{ $i->{id} } = $z;
  }
  $out->{itemZh} = \%itemZh;
  $out->{itemZhId} = \%itemZhId;
}
1;
