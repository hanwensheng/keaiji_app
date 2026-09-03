require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

Pod::Spec.new do |s|
  s.name = 'KeaijiVariableFont'
  s.version = package['version']
  s.summary = package['description']
  s.description = package['description']
  s.homepage = 'https://zhonghantong.vip'
  s.license = { :type => 'UNLICENSED' }
  s.author = { 'Keaiji' => 'Keaiji' }
  s.platforms = { :ios => '13.4' }
  s.source = { :path => '.' }
  s.source_files = 'ios/**/*.{h,m,mm}'
  s.dependency 'React-Core'
end
