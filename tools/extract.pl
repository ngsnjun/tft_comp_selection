# Usage: perl tools/extract.pl <cdragon en_us.json> <patch label> <ddragon dir> > data.js
# Builds a trimmed data file (units, traits, augments, items) for the live TFT sets.
# <ddragon dir> holds Riot Data Dragon tft-champion/tft-trait/tft-augments/tft-item.json (Set 19);
# Set 19 costs/traits/breakpoints come from tools/set19/*.txt because Data Dragon only has names + icons.
use strict; use warnings; use JSON::PP; use FindBin;
local $/; open my $F,'<:raw',$ARGV[0] or die $!; my $d=decode_json(<$F>);
my %item=map {$_->{apiName}=>$_} @{$d->{items}};
my @MODES=(['TFTSet17','Set 17 (Ranked)'],['TFTSet18','Set 18']);
sub icon { my $p=lc(shift//''); return '' if !$p || $p eq 'none'; $p=~s/\.(tex|dds)$/.png/; "https://raw.communitydragon.org/latest/game/$p" }
sub clean { my $t=shift//''; $t=~s/<br\s*\/?>/\n/gi; $t=~s/<[^>]+>//g; $t=~s/%i:[^%]+%//g; $t=~s/[ \t]+/ /g; $t=~s/\n{3,}/\n\n/g; $t=~s/^\s+|\s+$//g; $t }
sub fill { my ($t,$vars)=@_; $t//='';
  my %v=map {lc($_)=>$vars->{$_}} keys %{$vars||{}};
  $t=~s{@([A-Za-z0-9_.:{}]+?)(\*100)?@}{ my ($k,$m)=($1,$2); my $x=$v{lc $k};
     defined $x && !ref $x ? do { $x*=100 if $m; my $r=sprintf('%.1f',$x); $r=~s/\.0$//; $r } : '?' }ge; $t }
my %out=(version=>'', sets=>[]);
for my $m (@MODES){
  my ($s)=grep {$_->{mutator} eq $m->[0]} @{$d->{setData}}; next unless $s;
  my (%traits,%byApi,%sigs,%vars,%bysig);
  for my $t (@{$s->{traits}}){
    my @bp=map {{n=>$_->{minUnits},s=>$_->{style}}} grep {defined $_->{minUnits}} @{$t->{effects}};
    next unless @bp;
    my $n=$t->{name}; $byApi{$t->{apiName}}=$n;
    # some traits (e.g. Stargazer) have per-game variants; keep the most common breakpoint pattern
    my $sig=join("/",map {$_->{n}} @bp); $sigs{$n}{$sig}++;
    my $desc=clean($t->{desc}); $desc=~s/@[^@]+@/#/g;
    $bysig{$n}{$sig}={name=>$n,icon=>icon($t->{icon}),desc=>$desc,bp=>[grep {$_->{n}<=12} @bp],sig=>$sig};
  }
  for my $n (keys %bysig){ my ($best)=sort { $sigs{$n}{$b}<=>$sigs{$n}{$a} || length($b)<=>length($a) } keys %{$bysig{$n}}; $traits{$n}=$bysig{$n}{$best};
  }
  my @units;
  for my $c (@{$s->{champions}}){
    next unless $c->{cost}>=1 && $c->{cost}<=5 && @{$c->{traits}||[]};
    next if $c->{apiName}=~/Clone|Enemy|Fake|Tracker|PVE|Summon/i;
    my @tr=grep {$_ ne 'Choose Trait'} @{$c->{traits}};
    push @units,{id=>$c->{apiName},name=>$c->{name},cost=>$c->{cost},traits=>\@tr,role=>$c->{role}//'',
      icon=>icon($c->{squareIcon}||$c->{tileIcon}),range=>$c->{stats}{range}//0,
      ability=>{name=>$c->{ability}{name}//'',desc=>clean(do{my $x=$c->{ability}{desc}//''; $x=~s/@[^@]+@/#/g; $x})}};
  }
  my %used=map {$_=>1} map {@{$_->{traits}}} @units;
  my @tl=sort {$a->{name} cmp $b->{name}} grep {$used{$_->{name}}} values %traits;
  my @augs;
  for my $a (@{$s->{augments}}){
    my $x=$item{$a} or next; next unless $x->{name} && $x->{desc};
    my %vars; for my $k (keys %{$x->{effects}||{}}){ $vars{$k}=$x->{effects}{$k} }
    my $desc=clean(fill($x->{desc},\%vars));
    my %at=map {($byApi{$_}//'')=>1} @{$x->{associatedTraits}||[]}; delete $at{''}; my %ok=map {$_->{name}=>1} @tl; delete $at{$_} for grep {!$ok{$_}} keys %at;
    for my $t (@tl){ my $n=quotemeta $t->{name}; $at{$t->{name}}=1 if "$x->{name} $desc"=~/\b$n\b/i }
    my $tier= ($x->{icon}//'')=~/[-_](iii|3)\.tex$/i ? 3 : ($x->{icon}//'')=~/[-_](ii|2)\.tex$/i ? 2 : 1;
    push @augs,{id=>$a,name=>$x->{name},desc=>$desc,icon=>icon($x->{icon}),tier=>$tier,traits=>[sort keys %at]};
  }
  @augs=sort {$a->{name} cmp $b->{name}} @augs;
  push @{$out{sets}},{id=>$m->[0],label=>$m->[1],units=>[sort {$a->{cost}<=>$b->{cost}||$a->{name} cmp $b->{name}} @units],traits=>\@tl,augments=>\@augs};
}
# item recipes (completed item -> its two components), by display name; live.js (op.gg) overrides these
my %recipes;
for my $i (@{$d->{items}}) {
  next unless ($i->{apiName}//'') =~ /^TFT_Item_/ && @{$i->{composition}||[]}==2 && $i->{name} && $i->{name}!~/^tft_item_name/;
  my @c = map { ($item{$_}||{})->{name} } @{$i->{composition}};
  next if grep { !$_ } @c;
  $recipes{$i->{name}} //= \@c;
}
$out{recipes}=\%recipes;
require "$FindBin::Bin/set19.pl"; set19(\%out,$ARGV[2],"$FindBin::Bin/set19") if $ARGV[2];
$out{version}=$ARGV[1]//'';
print "window.TFT_DATA = ",JSON::PP->new->canonical->utf8->encode(\%out),";\n";
